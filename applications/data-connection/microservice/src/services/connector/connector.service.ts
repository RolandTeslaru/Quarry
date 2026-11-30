import * as path from 'node:path';
import { Injectable } from '@nestjs/common';
import { type CodeWorkspace, DataConnection, type Gatekeeper, type Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { REPOSITORY_ROOT } from '@quarry/platform-kernel/repository-root';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { CodeWorkspaceService, RepositoryTemplate } from '@quarry/code-workspace-microservice';

import ACCOUNT = DataConnection.ACCOUNT;

const DATA_CONNECTION = Principal.SELF('data-connection');



// A source's connector, as code: a workspace of its own (DataConnection.FS), rendered from its type's template and
// kept by Data Connection's account, one file per sync. A commit's check publishes its syncs' recipes; running a sync
// builds its dataset, as whoever starts it.
//
//   createWorkspace    the source's workspace, in its project's hidden folder (created the first time): created
//                      before the source, its RID saved on it
//   grantSource        what the account needs on a source once it exists: write on it, read on its credential
//   commitSync         a sync's file, committed: its dataset granted to the account first, so its check can publish it
//   getTemplate        the source type's connector template
@Injectable()
export class ConnectorService {

    constructor(
        private readonly codeWorkspaces: CodeWorkspaceService,
        private readonly gatekeeper:     GatekeeperService,
        private readonly library:        LibraryService,
    ) {}



    public async createWorkspace(
        principal:    Principal,
        sourceRid:    DataConnection.Source.Rid,
        definitionId: DataConnection.Source.DefinitionId,
        parentRid:    Library.Resource.Rid,
    ): Promise<CodeWorkspace.Rid> {

        const template   = await this.getTemplate(definitionId);
        const project    = await this.library.getProjectOf(principal, parentRid);
        const folderPath = DataConnection.FS.getFolderPath(project.name);

        // The project's hidden folder, created the first time: the account owns it, its members inherit their roles
        // on it. Granting again changes nothing.
        const folder = await this.library.ensureFolder(DATA_CONNECTION, folderPath, { hidden: true });

        await this.gatekeeper.grantMany(DATA_CONNECTION, [
            { resourceRid: folder.rid, subject: ACCOUNT.GrantSubject, role: 'owner' },
        ]);

        const workspace = await this.codeWorkspaces.createFromRepositoryTemplate(
            ACCOUNT,
            {
                name:        sourceRid,
                description: 'This source\'s connector, generated and kept by Data Connection.',
                parentRid:   folder.rid,
            },
            template,
            { SOURCE_RID: sourceRid },
        );

        return workspace.rid;
    }



    // The service grants them: the source's creator may not manage its credential. Granting again changes nothing.
    public async grantSource(source: DataConnection.Source): Promise<void> {

        const subject = ACCOUNT.GrantSubject;
        const grants: Pick<Gatekeeper.Grant, 'resourceRid' | 'subject' | 'role'>[] = [
            {
                resourceRid: source.rid,
                subject,
                role:        'editor',
            },
        ];

        if (source.credentialRid)
            grants.push({
                resourceRid: source.credentialRid,
                subject,
                role:        'viewer',
            });

        await this.gatekeeper.grantMany(DATA_CONNECTION, grants);
    }



    public async commitSync(source: DataConnection.Source, sync: DataConnection.Sync): Promise<void> {

        await this.gatekeeper.grantMany(DATA_CONNECTION, [
            { resourceRid: sync.outputDatasetRid, subject: ACCOUNT.GrantSubject, role: 'editor' },
        ]);

        const template = await this.getTemplate(source.definitionId);

        const files = RepositoryTemplate.renderInstance(template, {
            SYNC_SAFE_RID: getSafeRid(sync),
            SYNC_RID:      sync.rid,
            OUTPUT_RID:    sync.outputDatasetRid,
            SYNC_CONFIG:   JSON.stringify(sync.config),
        });

        await this.codeWorkspaces.commitFiles(ACCOUNT, source.workspaceRid, {
            message: `Sync ${sync.name}`,
            files,
        });
    }



    // The source type's connector template: what its workspace is created from, and what its probes run.
    public async getTemplate(definitionId: DataConnection.Source.DefinitionId): Promise<RepositoryTemplate.Loaded> {

        const directory = DataConnection.getCodeWorkspaceTemplateDirectory(definitionId);

        return RepositoryTemplate.load(path.join(REPOSITORY_ROOT, directory));
    }
}



// The sync's module, named after its RID, not its name: two names can't collide, and a rename moves nothing. A module
// name takes letters, digits and `_` only: ri.data-connection.main.sync.01a2…-7c3d → ri_data_connection_main_sync_01a2…_7c3d
function getSafeRid(sync: DataConnection.Sync): string {
    return sync.rid.replaceAll(/[.-]/g, '_');
}
