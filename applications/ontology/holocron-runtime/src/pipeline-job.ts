import type { AxiosInstance } from 'axios';
import type { Forge } from '@quarry/shared/domain';
import type { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';

export type HolocronRuntimeConfig = Extract<Forge.Recipe.RuntimeConfig, { type: 'holocron' }>;


// One job of an object type's pipeline, as its transform gets it. The server and Catalog are reached with the
// job's token.
export interface PipelineJob {
    readonly job:           Forge.Job;
    readonly recipe:        Forge.Recipe;
    readonly runtimeConfig: HolocronRuntimeConfig;
    readonly api:           AxiosInstance;
    readonly catalog:       CatalogHelper;
}
