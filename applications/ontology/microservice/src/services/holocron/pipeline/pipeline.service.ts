import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ConflictException, Injectable } from '@nestjs/common';
import { CodeWorkspace, Identity, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { CatalogService } from '@quarry/catalog-microservice';
import { CodeWorkspaceService, RepositoryTemplate } from '@quarry/code-workspace-microservice';

import Holocron = Ontology.Holocron;
import ObjectType = Ontology.ObjectType;

// Holocron's account, for what needs a member rather than the service: its pipelines workspaces, created and committed
// to as it, and their checks, which publish the recipes. It owns Holocron's project, and nothing else.
const HOLOCRON_ACCOUNT: Principal.User = {
    type:          'user',
    userRid:       Identity.InternalUser.Holocron.RID,
    workspaceRole: 'member',
    via:           'holocron',
};

// The pipelines' repository template: applications/ontology/holocron-pipelines.
const TEMPLATE_DIRECTORY = path.resolve(__dirname, '../../../../../holocron-pipelines');

// Each ontology's pipelines workspace, in its Holocron folder.
const WORKSPACE_NAME = 'Pipelines';

// A pipeline version's folder: v1, v2, …
const VERSION_FOLDER = /^v([1-9][0-9]*)$/;


// An object type's pipeline, as code: one workspace per ontology (Holocron.FS), one folder per object type in it, one
// file per pipeline version, rendered from the holocron-pipelines template and committed as Holocron's account. The
// commit's checks publish the version's recipe, and its outputs (v<N>/merged) are created then.
//
//   initialize         the object type's first version, v1, for one just created: its workspace created first if the
//                      ontology has none.
//   createReplacement  its next version, beside the live one, when a save changed what the pipeline reads. Taking
//                      over isn't built yet.
//
// Only for an object type whose every property reads from its backing dataset: ObjectTypeService checks that of
// each one it saves, before it calls here, so no pipeline is ever built on a missing or mistyped column.
//
// A version is known by its folder in the Library: the highest v<N> under the object type's.
@Injectable()
export class HolocronPipelineService {

    constructor(
        private readonly catalog:        CatalogService,
        private readonly codeWorkspaces: CodeWorkspaceService,
        private readonly library:        LibraryService,
    ) {}



    // 409 if the object type has a pipeline already.
    public async initialize(objectType: ObjectType): Promise<void> {

        if (await this.getLatestVersion(objectType) !== null)
            throw new ConflictException(`${objectType.apiName} has a pipeline already`);

        await this.commitVersion(objectType, 1);
    }



    // The object type before and after a save: a new version only if what the pipeline reads changed, not for a new
    // name or icon. 409 if it has no pipeline yet: initialize it first.
    public async createReplacement(before: ObjectType, after: ObjectType): Promise<void> {

        if (isDeepStrictEqual(getPipelineInputs(before), getPipelineInputs(after)))
            return;

        const latest = await this.getLatestVersion(after);

        if (latest === null)
            throw new ConflictException(`${after.apiName} has no pipeline to replace`);

        await this.commitVersion(after, latest + 1);
    }



    // The version's file, rendered for the object type and committed to its ontology's workspace. Its edits dataset is
    // made sure of first: the recipe reads it, and publishing needs every input to exist.
    private async commitVersion(objectType: ObjectType, version: number): Promise<void> {

        const template  = await RepositoryTemplate.load(TEMPLATE_DIRECTORY);
        const workspace = await this.getOrCreateWorkspace(objectType.ontologyRid, template);

        const editsPath = Holocron.FS.EditDataset.getPath(objectType.ontologyRid, objectType.rid);

        await this.catalog.getOrCreateByReference(HOLOCRON_ACCOUNT, editsPath);

        const files = RepositoryTemplate.renderInstance(template, {
            OBJECT_TYPE:     getPackageName(objectType),
            OBJECT_TYPE_RID: objectType.rid,
            VERSION:         String(version),
            BACKING_DATASET: objectType.backingDatasetRid,
            EDITS_DATASET:   editsPath,
            MERGED_DATASET:  Holocron.FS.MergedDataset.getPath(objectType.ontologyRid, objectType.rid, version),
            PRIMARY_KEY:     objectType.primaryKey,
            PROPERTIES:      JSON.stringify(getColumns(objectType)),
        });

        await this.codeWorkspaces.commitFiles(HOLOCRON_ACCOUNT, workspace, {
            message: `${objectType.apiName}: pipeline version ${version}`,
            files,
        });
    }



    // The ontology's pipelines workspace, created from the template the first time.
    private async getOrCreateWorkspace(ontologyRid: Ontology.Rid, template: RepositoryTemplate.Loaded): Promise<CodeWorkspace.Rid> {

        const workspacePath = `${Holocron.FS.getOntologyFolder(ontologyRid)}/${WORKSPACE_NAME}`;
        const existing = await this.library.findByPath(HOLOCRON_ACCOUNT, workspacePath);

        if (existing)
            return CodeWorkspace.Rid.parse(existing.rid);

        const { parentRid, name } = await this.library.ensureDestination(HOLOCRON_ACCOUNT, workspacePath);

        const workspace = await this.codeWorkspaces.createFromRepositoryTemplate(HOLOCRON_ACCOUNT, {
            name,
            description: 'The object types\' pipelines, generated and kept by Holocron.',
            parentRid,
        }, template, {});

        return workspace.rid;
    }



    // The highest v<N> folder under the object type's: null if it has none yet.
    private async getLatestVersion(objectType: ObjectType): Promise<number | null> {

        const folder = await this.library.findByPath(HOLOCRON_ACCOUNT, Holocron.FS.getObjectTypeFolder(objectType.ontologyRid, objectType.rid));

        if (!folder)
            return null;

        const versions = (await this.library.children(HOLOCRON_ACCOUNT, folder.rid))
            .map(child => VERSION_FOLDER.exec(child.name))
            .filter(match => match !== null)
            .map(match => Number(match[1]));

        return versions.length > 0 ? Math.max(...versions) : null;
    }
}



// The object type's folder in the workspace, a Python package: its API name in snake case, `OffshoreEntity` →
// `offshore_entity`.
function getPackageName(objectType: ObjectType): string {
    return Ontology.Naming.getWords(objectType.apiName).join('_').toLowerCase();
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
