import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import axios, { type AxiosInstance } from 'axios';
import { CodeWorkspace, DataConnection, Forge, Foundations, Keychain, Stdio } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';
import { System } from '@quarry/shared/server/system';
import { JobHandoff } from './job-handoff';
import { OutputUploads } from './output-uploads';
import { GitProcess } from './processes/git-process';
import { Process } from './processes/process';
import { PythonProcess } from './processes/python-process';

type CodeWorkspaceRuntimeConfig = Extract<Forge.Runtime.Config, { type: 'code-workspace' }>;


/**
 * One transform job: the workspace at the recipe's commit, its locked environment, then the transform —
 * its inputs read through signed URLs, each output file uploaded as Python finishes it, into transactions opened
 * here and committed here only if the transform and every upload succeeded. The job's token is the runtime's own,
 * scoped to the job's workspace, inputs and outputs: Git, Catalog, Keychain and Data Connection take it, as they
 * would a person's. The transform gets its credentials' values and its sources' connections, never the token.
 */
@Controller()
export class RuntimeController {

    private readonly log = System.log.withContext('Run');

    @MessagePattern('run')
    public async run(@Payload() request: Forge.Runtime.Run.Request): Promise<Stdio.Payload<Forge.Runtime.Run.Response>> {
        const { job, recipe, token, lastJob } = request;
        // The agent starts this image for this runtime type only.
        const runtimeConfig = recipe.runtimeConfig as CodeWorkspaceRuntimeConfig;

        this.log.info(`Running ${job.rid} (attempt ${job.attempt})`, {
            transform: runtimeConfig.transform,
            commit:    runtimeConfig.commit,
        });

        const repository = CodeWorkspace.Git.getRepositoryUrl(requireEnv('QUARRY_SERVER_URL'), runtimeConfig.workspaceRid);
        const api = axios.create({
            baseURL: requireEnv('QUARRY_SERVER_URL'),
            headers: { authorization: `Bearer ${token}` },
        });
        const catalog = new CatalogHelper(api);

        // 1. The code and its environment: the first process that fails ends the job.
        try {
            await GitProcess.clone(repository, token);
            await GitProcess.checkout(runtimeConfig.commit);
            await PythonProcess.createVirtualEnvironment();
            await PythonProcess.installLock();
        }
        catch (error) {
            if (error instanceof Process.Failure)
                return {
                    status:  'failed',
                    failure: { message: error.message },
                };

            throw error;
        }

        // 2. What the transform reads and where it writes: the job handoff Python is given on stdin. Pinned when it was claimed,
        //    with the versions the last run read for the inputs that ask for them, its credentials' values and its
        //    sources' connections.
        const inputs           = await catalog.getSignedReadUrls(job.inputs!);
        const lastRunInputUrls = await catalog.getSignedReadUrls(JobHandoff.getLastRunVersions(runtimeConfig, lastJob));
        const credentialValues = await this.revealCredentials(api, runtimeConfig);
        const connections      = await this.getConnections(api, runtimeConfig);
        const jobHandoff       = JobHandoff.create(job.rid, runtimeConfig, inputs, lastRunInputUrls, credentialValues, connections);

        // 3. The transform, writing into its outputs' transactions.
        await catalog.openTransactions(recipe);

        try {
            const failure = await this.transform(catalog, runtimeConfig, jobHandoff);

            if (failure) {
                await catalog.abortTransactions();

                return {
                    status:  'failed',
                    failure: { message: failure },
                };
            }

            await catalog.commitTransactions();

            return {
                status:  'succeeded',
                failure: null,
            };
        }
        catch (error) {
            await catalog.abortTransactions();

            throw error;
        }
    }



    // Each credential the transform declares, revealed with the job's token: write on it, recorded as a reveal by the
    // build's creator.
    private async revealCredentials(
        api:           AxiosInstance,
        runtimeConfig: CodeWorkspaceRuntimeConfig,
    ): Promise<Record<Keychain.Credential.Rid, Keychain.Credential.Values>> {

        const values: Record<Keychain.Credential.Rid, Keychain.Credential.Values> = {};

        for (const [, credentialRid] of Foundations.getEntries(runtimeConfig.credentialMapping)) {
            const revealed = await Keychain.API.Credential.reveal(api, credentialRid);

            values[credentialRid] = revealed.values;
        }

        return values;
    }



    // Each source the transform declares, from Data Connection with the job's token: it gives a source's credential
    // to a job only, and only for a source its recipe reads.
    private async getConnections(
        api:           AxiosInstance,
        runtimeConfig: CodeWorkspaceRuntimeConfig,
    ): Promise<Record<DataConnection.Source.Rid, DataConnection.API.Runtime.GetConnection.Response>> {

        const connections: Record<DataConnection.Source.Rid, DataConnection.API.Runtime.GetConnection.Response> = {};

        for (const [, sourceRid] of Foundations.getEntries(runtimeConfig.sourceMapping))
            connections[sourceRid] = await DataConnection.API.Runtime.getConnection(api, sourceRid);

        return connections;
    }



    // Its files uploaded as Python announces them. The transform's own failure first, else the uploads'; null if
    // both succeeded. Uploads under way settle either way.
    private async transform(catalog: CatalogHelper, runtimeConfig: CodeWorkspaceRuntimeConfig, jobHandoff: JobHandoff): Promise<string | null> {

        const uploads = new OutputUploads(catalog, JobHandoff.getOutputFolders(runtimeConfig));

        try {
            await PythonProcess.runTransform(jobHandoff, (line) => uploads.announce(line));
        }
        catch (error) {
            await uploads.finish();

            if (error instanceof Process.Failure)
                return error.message;

            throw error;
        }

        return uploads.finish();
    }
}
