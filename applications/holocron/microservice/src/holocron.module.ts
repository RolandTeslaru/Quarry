import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { Holocron } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { DatasetModule } from '@quarry/datasets-microservice';
import { CodeWorkspaceModule } from '@quarry/code-workspace-microservice';
import { ForgeModule } from '@quarry/forge-microservice';
import { KubesModule } from '@quarry/kubes-microservice';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { OntologySemanticModule } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageModule } from '@quarry/ontology-storage-microservice';
import { HolocronService } from './holocron.service';
import { ForgeJobRunnerService } from './services/forge-job-runner/forge-job-runner.service';
import { ObjectTypeIndexService } from './services/object-type-index/object-type-index.service';
import { IndexationTools } from './controllers/indexation.tools';
import { LinkTypeChangedProcessor } from './listeners/link-type-changed.processor';
import { ObjectTypeChangedProcessor } from './listeners/object-type-changed.processor';
import { HolocronController } from './controllers/http.controller';
import { BackingDatasetUpdatedProcessor } from './listeners/backing-dataset-updated.processor';
import { BuildCanceledProcessor } from './listeners/build-canceled.processor';
import { JobFailedProcessor } from './listeners/job-failed.processor';
import { RecipeChangedProcessor } from './listeners/recipe-changed.processor';
import { PipelineRepository } from './services/pipeline/pipeline.repository';
import { PipelineService } from './services/pipeline/pipeline.service';

@Module({
    imports:     [
        OntologyStorageModule,
        OntologySemanticModule,
        DatasetModule,
        CodeWorkspaceModule,
        ForgeModule,
        IdentityModule,
        KubesModule,
        LibraryModule,
        DurableModule.registerQueue(
            Holocron.EventListener.ObjectTypeChanged,
            Holocron.EventListener.LinkTypeChanged,
            Holocron.EventListener.RecipeChanged,
            Holocron.EventListener.BackingDatasetUpdated,
            Holocron.EventListener.JobFailed,
            Holocron.EventListener.BuildCanceled,
        ),
        BullModule.registerQueue(
            { name: Holocron.EventListener.ObjectTypeChanged.name },
            { name: Holocron.EventListener.LinkTypeChanged.name },
            { name: Holocron.EventListener.RecipeChanged.name },
            { name: Holocron.EventListener.BackingDatasetUpdated.name },
            { name: Holocron.EventListener.JobFailed.name },
            { name: Holocron.EventListener.BuildCanceled.name },
        ),
    ],
    controllers: [
        HolocronController,
    ],
    providers:   [
        IndexationTools,
        ObjectTypeChangedProcessor,
        LinkTypeChangedProcessor,
        PipelineRepository,
        PipelineService,
        ObjectTypeIndexService,
        HolocronService,
        ForgeJobRunnerService,
        RecipeChangedProcessor,
        BackingDatasetUpdatedProcessor,
        JobFailedProcessor,
        BuildCanceledProcessor,
    ],
    exports:     [HolocronService],
})
export class HolocronModule {}
