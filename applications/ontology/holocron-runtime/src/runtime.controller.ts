import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import axios from 'axios';
import { Forge, type Stdio } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';
import { System } from '@quarry/shared/server/system';
import type { HolocronRuntimeConfig } from './pipeline-job';
import { GenerationTransform } from './transforms/generation-transform';

// One generation job: its object type's merged dataset loaded into its next generation, with the job's token, which is
// the runtime's own. A transform that throws fails the job.
@Controller()
export class RuntimeController {

    private readonly log = System.log.withContext('Run');



    @MessagePattern('run')
    public async run(@Payload() request: Forge.Runtime.Run.Request): Promise<Stdio.Payload<Forge.Runtime.Run.Response>> {

        const { job, recipe, token } = request;
        // The agent starts this image for this runtime type only.
        const runtimeConfig = recipe.runtimeConfig as HolocronRuntimeConfig;

        this.log.info(`Running ${job.rid} (attempt ${job.attempt})`, {
            objectTypeRid: runtimeConfig.objectTypeRid,
        });

        const api = axios.create({
            baseURL: requireEnv('QUARRY_SERVER_URL'),
            headers: { authorization: `Bearer ${token}` },
        });

        await GenerationTransform.run({
            job,
            recipe,
            runtimeConfig,
            api,
            catalog: new CatalogHelper(api),
        });

        return { status: 'succeeded', failure: null };
    }
}
