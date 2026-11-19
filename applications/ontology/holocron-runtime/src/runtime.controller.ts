import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import axios from 'axios';
import { Forge, type Ontology, type Stdio } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';
import { System } from '@quarry/shared/server/system';
import type { HolocronRuntimeConfig, PipelineJob } from './pipeline-job';
import { IndexTransform } from './transforms/index-transform';
import { MergeTransform } from './transforms/merge-transform';

// The pipeline's predefined transforms, by what a recipe names them.
const TRANSFORMS: Record<Ontology.Holocron.Transform, (job: PipelineJob) => Promise<void>> = {
    merge: MergeTransform.run,
    index: IndexTransform.run,
};


// One job of an object type's pipeline: the transform its recipe names, run with the job's token, which is the
// runtime's own. A transform that throws fails the job.
@Controller()
export class RuntimeController {

    private readonly log = System.log.withContext('Run');



    @MessagePattern('run')
    public async run(@Payload() request: Forge.Runtime.Run.Request): Promise<Stdio.Payload<Forge.Runtime.Run.Response>> {

        const { job, recipe, token } = request;
        // The agent starts this image for this runtime type only.
        const runtimeConfig = recipe.runtimeConfig as HolocronRuntimeConfig;

        this.log.info(`Running ${job.rid} (attempt ${job.attempt})`, {
            transform:     runtimeConfig.transform,
            objectTypeRid: runtimeConfig.objectTypeRid,
        });

        const api = axios.create({
            baseURL: requireEnv('QUARRY_SERVER_URL'),
            headers: { authorization: `Bearer ${token}` },
        });

        await TRANSFORMS[runtimeConfig.transform]({
            job,
            recipe,
            runtimeConfig,
            api,
            catalog: new CatalogHelper(api),
        });

        return { status: 'succeeded', failure: null };
    }
}
