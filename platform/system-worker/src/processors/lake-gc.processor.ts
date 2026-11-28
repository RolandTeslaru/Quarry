import { Processor } from '@nestjs/bullmq';
import { Catalog } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { api } from '@quarry/shared/server/internal-api';
import { JobProcessor } from '@quarry/shared/server/queue';

const STALE_OPEN_HOURS = 24;
const SWEEP_ABORTED_DAYS = 7;

/** Lake GC: the Catalog service aborts stale transactions and deletes the files of aborted ones from the Lake. */
@Processor(Catalog.Queue.LakeGc.Definition.name, { concurrency: 1 })
export class LakeGcProcessor extends JobProcessor<typeof Catalog.Queue.LakeGc.Definition> {

    protected readonly definition = Catalog.Queue.LakeGc.Definition;

    private readonly log = System.log.withContext('LakeGc');

    protected async handle(): Promise<Catalog.Queue.LakeGc.Result> {
        const result = await Catalog.API.Internal.lakeGc(api, { staleOpenHours: STALE_OPEN_HOURS, sweepAbortedDays: SWEEP_ABORTED_DAYS });

        if (result.aborted > 0 || result.filesDeleted > 0)
            this.log.info(`Aborted ${result.aborted} stale transactions, deleted ${result.filesDeleted} files`);

        return result;
    }
}
