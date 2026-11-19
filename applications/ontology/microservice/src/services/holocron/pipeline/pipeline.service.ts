import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ConflictException, Injectable } from '@nestjs/common';
import { CodeWorkspace, type Dataset, Forge, Foundations, Ontology } from '@quarry/shared/domain';
import { REPOSITORY_ROOT } from '@quarry/platform-kernel/repository-root';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { CatalogService } from '@quarry/catalog-microservice';
import { CodeWorkspaceService, RepositoryTemplate } from '@quarry/code-workspace-microservice';
import { ForgeService } from '@quarry/forge-microservice';
import { PipelineRepository } from './pipeline.repository';

import Holocron = Ontology.Holocron;
import Version = Ontology.Holocron.Pipeline.Version;
import ObjectType = Ontology.ObjectType;

type IndexConfig = Extract<Forge.Runtime.Config, { type: 'holocron' }>;

const TEMPLATE_DIRECTORY = path.join(REPOSITORY_ROOT, Holocron.CODE_WORKSPACE_TEMPLATE_DIRECTORY);

// An index job's machine: it streams the merged dataset into the tabular database.
const INDEX_COMPUTE: Forge.Recipe.Compute = { cpuCores: 1, memoryGb: 4 };



// An object type's pipeline, as code: a workspace of its own (Holocron.FS), one file per pipeline version, rendered from
// the holocron-pipelines template and committed as Holocron's account. A commit's checks republish only this object
// type's recipes, and a failing one holds up only its pipeline.
//
//   initialize         the object type's first version, v1, for one just created: its workspace created first, and its
//                      pipeline kept (holocron.pipeline), never run yet.
//   createReplacement  its next version, beside the live one, when a save changed what the pipeline reads.
//   run                the latest version run, as one Forge build of two jobs: merge (the Code Workspace
//                      runtime) writes v<N>/merged, then index (Holocron's runtime) copies it into the object type's
//                      next index version in the tabular database. A replacement's index is its takeover.
//
// Each version is two recipes: merge, published by the workspace's check run, and index, published here with the
// object type as its producer, so the check run's next publish doesn't drop it. Both run as Holocron's account, which
// HolocronService grants what they read and write before a pipeline is made.
//
// Only for an object type whose every property reads from its backing dataset: ObjectTypeService checks that of
// each one it saves, before it calls here, so no pipeline is ever built on a missing or mistyped column.
//
// Its versions are kept with it: latestVersion is the newest committed. A version's row moves on only once its file is
// committed, so a failed commit leaves the pipeline as it was.
@Injectable()
export class PipelineService {

    constructor(
        private readonly repository:     PipelineRepository,
        private readonly forge:          ForgeService,
        private readonly catalog:        CatalogService,
        private readonly codeWorkspaces: CodeWorkspaceService,
        private readonly library:        LibraryService,
    ) {}



    // 409 if the object type has a pipeline already.
    public async initialize(objectType: ObjectType): Promise<void> {

        if (await this.repository.get(Holocron.ACCOUNT, objectType.rid))
            throw new ConflictException(`${objectType.apiName} has a pipeline already`);

        const version   = Holocron.Pipeline.FIRST_VERSION;
        const mergedRid = await this.ensureDatasets(objectType, version);

        await this.repository.create(Holocron.ACCOUNT, objectType.rid, mergedRid);
        await this.commitVersion(objectType, version, mergedRid, null);
    }



    // The object type before and after a save: a new version only if what the pipeline reads changed, not for a new
    // name or icon. Its commit deletes the last version's file: a workspace holds one version at a time. 409 if it has
    // no pipeline yet: initialize it first.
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



    // The latest version run: its merge, then its index, as one Forge build. 409 if the object type has no pipeline.
    public async run(objectType: ObjectType): Promise<void> {

        const pipeline = await this.repository.get(Holocron.ACCOUNT, objectType.rid);

        if (!pipeline)
            throw new ConflictException(`${objectType.apiName} has no pipeline to run`);

        const { build } = await this.forge.initializeBuild(Holocron.ACCOUNT, Forge.API.CreateBuild.Request.parse({
            target: { type: 'manual', resourceRids: [pipeline.mergedDatasetRid, objectType.rid] },
        }));

        await this.repository.setStatus(Holocron.ACCOUNT, objectType.rid, { status: 'indexing', buildRid: build.rid, error: null });
    }



    // The pipeline whose latest version writes this dataset: null for an older version's, or a dataset no pipeline
    // writes. How a published recipe is known to be a pipeline's.
    public async getByMergedDataset(datasetRid: Dataset.Rid): Promise<Ontology.Holocron.Pipeline | null> {
        return this.repository.getByMergedDataset(Holocron.ACCOUNT, datasetRid);
    }



    // What a version needs before its row names it and its file is committed: its datasets, which its recipes name and
    // publishing needs to exist. The check run's publish then finds v<N>/merged by its path. Its merged dataset.
    private async ensureDatasets(objectType: ObjectType, version: Version): Promise<Dataset.Rid> {

        const editsPath  = Holocron.FS.EditDataset.getPath(objectType.ontologyRid, objectType.rid);
        const mergedPath = Holocron.FS.MergedDataset.getPath(objectType.ontologyRid, objectType.rid, version);

        await this.catalog.getOrCreateByReference(Holocron.ACCOUNT, editsPath);

        const merged = await this.catalog.getOrCreateByReference(Holocron.ACCOUNT, mergedPath);

        return merged.rid;
    }



    // The version's file committed to the object type's workspace, replacing the last version's if there was one, and
    // its index recipe published.
    private async commitVersion(objectType: ObjectType, version: Version, mergedRid: Dataset.Rid, replacing: Version | null): Promise<void> {

        const template  = await RepositoryTemplate.load(TEMPLATE_DIRECTORY);
        const workspace = await this.getOrCreateWorkspace(objectType, template);

        const files: Record<string, string | null> = renderVersion(template, objectType, version);

        // The last version's file, gone in the same commit: its path, rendered as its own.
        if (replacing !== null)
            for (const file of Object.keys(renderVersion(template, objectType, replacing)))
                files[file] = null;

        await this.codeWorkspaces.commitFiles(Holocron.ACCOUNT, workspace, {
            message: replacing === null
                ? `${objectType.apiName}: pipeline version ${version}`
                : `${objectType.apiName}: pipeline version ${version}, replacing ${replacing}`,
            files,
        });

        await this.publishIndexRecipe(objectType, mergedRid);
    }



    // The version's index: its merged dataset, whose columns are the properties already, copied into the object type's
    // next index version. The object type's only recipe as producer, replacing the last version's.
    private async publishIndexRecipe(objectType: ObjectType, mergedRid: Dataset.Rid): Promise<void> {

        const properties: IndexConfig['properties'] = {};

        for (const [apiName, property] of Foundations.getEntries(objectType.properties))
            properties[apiName] = { type: property.type, column: apiName };

        await this.forge.publishRecipes(Holocron.ACCOUNT, objectType.rid, Foundations.MAIN_BRANCH, [{
            runtimeConfig: {
                type:          'holocron',
                transform:     'index',
                objectTypeRid: objectType.rid,
                primaryKey:    objectType.primaryKey,
                properties,
            },
            inputDatasetRids: [mergedRid],
            outputs:          { [objectType.rid]: { kind: 'object-type' } },
            compute:          INDEX_COMPUTE,
        }]);
    }



    // The object type's pipeline workspace, created from the template the first time.
    private async getOrCreateWorkspace(objectType: ObjectType, template: RepositoryTemplate.Loaded): Promise<CodeWorkspace.Rid> {

        const workspacePath = Holocron.FS.getCodeWorkspacePath(objectType.ontologyRid, objectType.rid);
        const existing = await this.library.findByPath(Holocron.ACCOUNT, workspacePath);

        if (existing)
            return CodeWorkspace.Rid.parse(existing.rid);

        const { parentRid, name } = await this.library.ensureDestination(Holocron.ACCOUNT, workspacePath);

        const workspace = await this.codeWorkspaces.createFromRepositoryTemplate(Holocron.ACCOUNT, {
            name,
            description: `${objectType.apiName}'s pipeline, generated and kept by Holocron.`,
            parentRid,
        }, template, {});

        return workspace.rid;
    }
}



// Each property's backing column, by its API name.
function getColumns(objectType: ObjectType): Record<string, string> {

    const columns: Record<string, string> = {};

    for (const [apiName, property] of Object.entries(objectType.properties))
        columns[apiName] = property.column;

    return columns;
}



// What a pipeline version is built from: a change to any of them is a new version.
function getPipelineInputs(objectType: ObjectType) {
    return {
        backingDatasetRid: objectType.backingDatasetRid,
        primaryKey:        objectType.primaryKey,
        properties:        objectType.properties,
    };
}



// A version's file, rendered for the object type.
function renderVersion(template: RepositoryTemplate.Loaded, objectType: ObjectType, version: Version): Record<string, string> {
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
