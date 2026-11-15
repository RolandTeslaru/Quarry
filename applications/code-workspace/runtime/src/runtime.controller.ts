import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import axios from 'axios';
import { CodeWorkspace, Forge, Stdio } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';
import { System } from '@quarry/shared/server/system';
import { JobFile } from './job-file';
import { OutputUploads } from './output-uploads';
import { GitProcess } from './processes/git-process';
import { Process } from './processes/process';
import { PythonProcess } from './processes/python-process';

type CodeWorkspaceRuntimeConfig = Extract<Forge.Recipe.RuntimeConfig, { type: 'code-workspace' }>;


/**
 * One transform job: the workspace at the recipe's commit, its locked environment, then the transform —
 * its inputs read through signed URLs, each output file uploaded as Python finishes it, into transactions opened
 * here and committed here only if the transform and every upload succeeded. The job's token is the runtime's own,
 * scoped to the job's workspace, inputs and outputs: Git and Catalog take it, as they would a person's.
 */
@Controller()
export class RuntimeController {

    private readonly log = System.log.withContext('Run');

    @MessagePattern('run')
    public async run(@Payload() request: Forge.Runtime.Run.Request): Promise<Stdio.Payload<Forge.Runtime.Run.Response>> {
        const { job, recipe, token } = request;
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

        // 2. What the transform reads and where it writes: the job file Python is given on stdin. Pinned when it was claimed.
        const inputs  = await catalog.getSignedReadUrls(job.inputs!);
        const jobFile = JobFile.create(job.rid, runtimeConfig, inputs);

        // 3. The transform, writing into its outputs' transactions.
        await catalog.openTransactions(recipe);

        try {
            const failure = await this.transform(catalog, runtimeConfig, jobFile);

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



    // Its files uploaded as Python announces them. The transform's own failure first, else the uploads'; null if
    // both succeeded. Uploads under way settle either way.
    private async transform(catalog: CatalogHelper, runtimeConfig: CodeWorkspaceRuntimeConfig, jobFile: JobFile): Promise<string | null> {

        const uploads = new OutputUploads(catalog, JobFile.getOutputFolders(runtimeConfig));

        try {
            await PythonProcess.runTransform(jobFile, (line) => uploads.announce(line));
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
