import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ConflictException, Injectable } from '@nestjs/common';
import { CodeWorkspace, type Dataset, Forge, Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import { REPOSITORY_ROOT } from '@quarry/platform-kernel/repository-root';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { RealtimeService } from '@quarry/platform-kernel/services/Realtime/realtime.service';
import { DatasetService } from '@quarry/datasets-microservice';
import { CodeWorkspaceService } from '@quarry/code-workspace-microservice';
import { RepositoryTemplate } from '@quarry/shared/server/repository-template';
import { ForgeService } from '@quarry/forge-microservice';
import { PipelineRepository } from './pipeline.repository';

import Version          = Holocron.Pipeline.Version;
import ObjectType       = Ontology.ObjectType;
import GenerationConfig = Forge.Runtime.Config.Holocron;

const TEMPLATE_DIRECTORY = path.join(REPOSITORY_ROOT, Holocron.CODE_WORKSPACE_TEMPLATE_DIRECTORY);

const GENERATION_COMPUTE: Forge.Recipe.Compute = {
    cpuCores: 1,
    memoryGb: 4,
};



@Injectable()
export class PipelineService {

    public constructor(
        private readonly repository:     PipelineRepository,
        private readonly forge:          ForgeService,
        private readonly datasets:       DatasetService,
        private readonly codeWorkspaces: CodeWorkspaceService,
        private readonly library:        LibraryService,
        private readonly realtime:       RealtimeService,
    ) {}



    public async initialize(objectType: ObjectType): Promise<void> {

        const version   = Holocron.Pipeline.FIRST_VERSION;
        const mergedRid = await this.ensureDatasets(objectType, version);

        // A retry can already have its first row and datasets but no committed workspace files.
        await this.repository.ensureFirstVersion(Holocron.ACCOUNT, objectType.rid, mergedRid);
        await this.commitVersion(objectType, version, mergedRid, null);
    }



    // Changes to the name or icon leave the current pipeline intact.
    public async createReplacement(before: ObjectType, after: ObjectType): Promise<void> {

        if (isDeepStrictEqual(getPipelineInputs(before), getPipelineInputs(after)))
            return;

        const pipeline = await this.repository.get(Holocron.ACCOUNT, after.rid);

        if (!pipeline)
            throw new ConflictException(`${after.apiName} has no pipeline to replace`);

        const version   = Holocron.Pipeline.getNextVersion(pipeline.latestVersion);
        const mergedRid = await this.ensureDatasets(after, version);

        await this.repository.setLatestVersion(Holocron.ACCOUNT, after.rid, version, mergedRid);
        await this.commitVersion(after, version, mergedRid, pipeline.latestVersion);
    }



    public async start(objectType: ObjectType): Promise<void> {

        const pipeline = await this.repository.get(Holocron.ACCOUNT, objectType.rid);

        if (!pipeline)
            throw new ConflictException(`${objectType.apiName} has no pipeline to start`);

        // Only datasets go stale, so an unforced build would skip the object type's generation job.
        const request = Forge.API.CreateBuild.Request.parse({
            forceBuild: true,
            target: {
                type:         'manual',
                resourceRids: [pipeline.mergedDatasetRid, objectType.rid],
            },
        });

        const { build } = await this.forge.startBuild(Holocron.ACCOUNT, request);

        const indexing = await this.repository.setStatus(Holocron.ACCOUNT, objectType.rid, {
            status:   'indexing',
            buildRid: build.rid,
            error:    null,
        });

        this.announce(indexing);
    }



    public async get(objectTypeRid: ObjectType.Rid): Promise<Holocron.Pipeline | null> {
        return this.repository.get(Holocron.ACCOUNT, objectTypeRid);
    }



    public async setIndexed(objectTypeRid: ObjectType.Rid): Promise<void> {

        const indexed = await this.repository.setIndexed(Holocron.ACCOUNT, objectTypeRid);

        this.announce(indexed);
    }



    // A late failure must leave a newer build alone.
    public async setFailed(job: Forge.Job): Promise<void> {

        const failed = await this.repository.setFailed(Holocron.ACCOUNT, job.buildRid, job.failure?.message ?? null);

        this.announce(failed);
    }



    // Canceled jobs emit no JobFailed event.
    public async setCanceled(buildRid: Forge.Build.Rid): Promise<void> {

        const canceled = await this.repository.setFailed(Holocron.ACCOUNT, buildRid, 'Its build was canceled');

        this.announce(canceled);
    }



    private announce(pipeline: Holocron.Pipeline | null): void {

        if (!pipeline)
            return;

        this.realtime.emitEvent({
            ...Holocron.Event.create('holocron:pipeline:updated', { pipeline }),
            channel: Holocron.Event.getChannel(pipeline.objectTypeRid),
        });
    }



    public async getByMergedDataset(datasetRid: Dataset.Rid): Promise<Holocron.Pipeline | null> {
        return this.repository.getByMergedDataset(Holocron.ACCOUNT, datasetRid);
    }



    private async ensureDatasets(objectType: ObjectType, version: Version): Promise<Dataset.Rid> {

        const editsPath  = Holocron.FS.EditDataset.getPath(objectType.ontologyRid, objectType.rid);
        const mergedPath = Holocron.FS.MergedDataset.getPath(objectType.ontologyRid, objectType.rid, version);

        const edits = await this.datasets.getOrCreateByReference(Holocron.ACCOUNT, editsPath);

        // Forge builds only from inputs with data, and the merge reads the edits from its first run: an empty first version.
        if (edits.lastSequence === 0)
            await this.datasets
                .begin(Holocron.ACCOUNT, edits.rid, 'append', { type: 'user-api' })
                .commit();

        const merged = await this.datasets.getOrCreateByReference(Holocron.ACCOUNT, mergedPath);

        return merged.rid;
    }



    private async commitVersion(
        objectType: ObjectType,
        version:    Version,
        mergedRid:  Dataset.Rid,
        replacing:  Version | null,
    ): Promise<void> {

        const template  = await RepositoryTemplate.load(TEMPLATE_DIRECTORY);
        const workspace = await this.getOrCreateWorkspace(objectType, template);

        const files: Record<string, string | null> = renderVersion(template, objectType, version);

        // The last version's file, gone in the same commit: its path, rendered as its own.
        if (replacing !== null)
            for (const file of Object.keys(renderVersion(template, objectType, replacing)))
                files[file] = null;

        let message = `${objectType.apiName}: pipeline version ${version}`;

        if (replacing !== null)
            message = `${message}, replacing ${replacing}`;

        // A successful workspace check can start indexing immediately.
        await this.publishGenerationRecipe(objectType, mergedRid);

        await this.codeWorkspaces.commitFiles(Holocron.ACCOUNT, workspace, {
            message,
            files,
        });
    }



    // The merge has already renamed the backing columns to their property API names.
    private async publishGenerationRecipe(objectType: ObjectType, mergedRid: Dataset.Rid): Promise<void> {

        const properties: GenerationConfig['properties'] = Object.fromEntries(
            Object.entries(objectType.properties).map(([apiName, property]) => [
                apiName,
                {
                    type:   property.type,
                    column: apiName,
                },
            ]),
        );

        await this.forge.recipes.publish(Holocron.ACCOUNT, objectType.rid, Foundations.MAIN_BRANCH, [{
            runtimeConfig: {
                type:          'holocron',
                objectTypeRid: objectType.rid,
                primaryKey:    objectType.primaryKey,
                properties,
            },
            inputs: {
                [mergedRid]: {
                    kind:             'dataset',
                    gatekeeperAction: 'read',
                },
            },
            outputs: {
                [objectType.rid]: { kind: 'object-type' },
            },
            compute: GENERATION_COMPUTE,
        }]);
    }



    private async getOrCreateWorkspace(
        objectType: ObjectType,
        template:   RepositoryTemplate.Loaded,
    ): Promise<CodeWorkspace.Rid> {

        const workspacePath = Holocron.FS.getCodeWorkspacePath(objectType.ontologyRid, objectType.rid);
        const existing      = await this.library.findByPath(Holocron.ACCOUNT, workspacePath);

        if (existing)
            return CodeWorkspace.Rid.parse(existing.rid);

        const { parentRid, name } = await this.library.ensureDestination(Holocron.ACCOUNT, workspacePath);

        const workspace = await this.codeWorkspaces.createFromRepositoryTemplate(
            Holocron.ACCOUNT,
            {
                name,
                description: `${objectType.apiName}'s pipeline, generated and kept by Holocron.`,
                parentRid,
            },
            template,
            {},
        );

        return workspace.rid;
    }
}



function getColumns(objectType: ObjectType): Record<string, string> {
    return Object.fromEntries(
        Object.entries(objectType.properties).map(([apiName, property]) => [apiName, property.column]),
    );
}



// What a pipeline version is built from: a change to any of them is a new version.
function getPipelineInputs(objectType: ObjectType) {
    return {
        backingDatasetRid: objectType.backingDatasetRid,
        primaryKey:        objectType.primaryKey,
        properties:        objectType.properties,
    };
}



function renderVersion(
    template:   RepositoryTemplate.Loaded,
    objectType: ObjectType,
    version:    Version,
): Record<string, string> {
    return RepositoryTemplate.renderInstance(template, {
        OBJECT_TYPE_RID: objectType.rid,
        VERSION:         String(version),
        BACKING_DATASET: objectType.backingDatasetRid,
        EDITS_DATASET:   Holocron.FS.EditDataset.getPath(objectType.ontologyRid, objectType.rid),
        MERGED_DATASET:  Holocron.FS.MergedDataset.getPath(objectType.ontologyRid, objectType.rid, version),
        PRIMARY_KEY:     objectType.primaryKey,
        PROPERTIES:      JSON.stringify(getColumns(objectType)),
    });
}
