import { Catalog, Dataset, type Stdio } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { StdioEvent, StdioMiddleware, StdioRequest } from '@quarry/platform-kernel/infra/stdio';
import type { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import type { DatasetService } from '../../dataset.service';

import DatasetsOutput = Dataset.DatasetsOutput;

/** How often the transactions are renewed while the process runs: well within their lease. */
const RENEW_INTERVAL_MS = 10_000;


// A job's dataset outputs, written by the process it runs (Dataset.DatasetsOutput): one leased transaction on each,
// opened as the job's token and renewed while it runs; a write URL for each file it completes; each file it uploads
// registered into its output's transaction. Committed, with the views they bring, if the process exits 0; aborted
// otherwise, or if the run broke.
//
//   start          the transactions opened, their renewal started
//   getWriteUrl    where to PUT one file of an output
//   registerFile   the file joins its output's next version
//   finish         committed or aborted, the renewal stopped
export class DatasetsOutputMiddleware extends StdioMiddleware {

    private transactions: Record<Dataset.Rid, Catalog.Transaction.Rid> = {};

    private renewals: NodeJS.Timeout | undefined;

    public constructor(
        private readonly datasets:    DatasetService,
        private readonly catalog:     CatalogService,
        private readonly principal:   Principal.User,
        private readonly outputs:     Record<string, Dataset.Rid>,    // parameter → dataset
        private readonly openings:    Catalog.Transaction.Opening<Dataset.Rid>[],
    ) {
        super();
    }



    public override async start(): Promise<void> {

        const opened = await this.catalog.transactions.openMany(this.principal, this.openings);

        this.transactions = Object.fromEntries(opened.map(transaction => [transaction.targetRid, transaction.rid]));

        this.renewals = setInterval(
            () => void this.catalog.transactions.heartbeatMany(this.principal, this.transactions),
            RENEW_INTERVAL_MS,
        );
    }



    @StdioRequest(DatasetsOutput.WriteUrl.Request)
    public async getWriteUrl(
        request: DatasetsOutput.WriteUrl.Request,
    ): Promise<Stdio.Payload<DatasetsOutput.WriteUrl.Response>> {

        const { output, file } = request;

        const datasetRid     = this.outputs[output];
        const transactionRid = this.transactions[datasetRid];

        return {
            url: await this.catalog.transactions.write.getSignedWriteUrl(this.principal, datasetRid, transactionRid, file)
        };
    }



    @StdioEvent(DatasetsOutput.FileUploaded)
    public async registerFile(event: DatasetsOutput.FileUploaded): Promise<void> {

        const { output, file, bytes } = event;

        const datasetRid     = this.outputs[output];
        const transactionRid = this.transactions[datasetRid];

        await this.catalog.transactions.write.registerFile(this.principal, datasetRid, transactionRid, file, bytes);
    }



    // Aborting after a commit does nothing: only open transactions are aborted.
    public override async finish(result: StdioMiddleware.Result): Promise<void> {

        clearInterval(this.renewals);

        if ('exitCode' in result && result.exitCode === 0)
            await this.datasets.commitMany(this.principal, this.transactions);

        await this.catalog.transactions.abortMany(this.principal, this.transactions);
    }
}
