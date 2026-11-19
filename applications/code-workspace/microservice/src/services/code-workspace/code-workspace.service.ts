import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { CodeWorkspace, type Dataset, type Identity, Library, type Platform } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { CodeWorkspaceRepository } from './code-workspace.repository';
import { CIService } from '../ci/ci.service';
import { GitRepos } from '../git/git-repos';
import { CodeWorkspaceWorkerClient } from './worker/code-workspace-worker.client';
import { TEMPLATES, TEMPLATES_WIRE, type TemplateParams, type WorkspaceTemplate } from './templates';
import { RepositoryTemplate } from './templates/repository-template';

/**
 * Code Workspaces — library resources, each a bare Git repository of
 * transforms (docs/design/transforms.md).
 *
 *   discover  see it exists
 *   read      open it (a session — previews run in it), clone it
 *   write     push to it
 *   manage    share it (Gatekeeper grants)
 *
 * Rows are RLS's. Creating one builds its repository (the rendered template,
 * locked) before the row, so write on the parent is asserted first.
 */
@Injectable()
export class CodeWorkspaceService {

    private readonly log = System.log.withContext('CodeWorkspace');

    constructor(
        private readonly gatekeeper:      GatekeeperService,
        private readonly identity:        IdentityService,
        private readonly library:         LibraryService,
        private readonly gitRepos:        GitRepos,
        private readonly repository:      CodeWorkspaceRepository,
        private readonly worker:          CodeWorkspaceWorkerClient,
        public readonly ci:               CIService,
    ) {}

    getTemplates(): Record<CodeWorkspace.Template.Id, CodeWorkspace.Template> {
        return TEMPLATES_WIRE;
    }

    getTemplate(id: CodeWorkspace.Template.Id): WorkspaceTemplate {
        const template = TEMPLATES[id];

        if (!template)
            throw new BadRequestException(`Unknown template '${id}'`);

        return template;
    }

    async list(principal: Principal): Promise<CodeWorkspace[]> {
        return this.repository.list(principal);
    }

    async create(principal: Principal.User, request: CodeWorkspace.API.Create.Request): Promise<CodeWorkspace> {
        const template = this.getTemplate(request.templateId);

        await this.gatekeeper.assert(principal, 'write', request.parentRid);

        const params = await this.getTemplateParams(principal, request);
        const author = await this.identity.me(principal);
        const rid = CodeWorkspace.createRid();

        await this.gitRepos.create(rid, {
            author:   { name: author.displayName, email: author.email },
            message:  `Create ${request.name} from the ${template.displayName} template`,
            populate: directory => render(template, params, directory),
        });

        try {
            const workspace = await this.repository.create(principal, {
                rid,
                name:        request.name,
                description: request.description,
                parentRid:   request.parentRid,
                templateId:  template.id,
            });

            this.log.info(`Created ${rid} from ${template.id}`);

            await this.ci.queueChecksForPush(principal, rid, {});

            return workspace;
        }
        catch (error) {
            await this.gitRepos.remove(rid);

            throw error;
        }
    }

    /**
     * A workspace whose first commit is a repository template's workspace files, rendered with these values: what
     * another application keeps its own code in (Holocron's pipelines). Like create, write on the parent first.
     */
    async createFromRepositoryTemplate(
        principal: Principal.User,
        request:   Pick<CodeWorkspace.API.Create.Request, 'name' | 'description' | 'parentRid'>,
        template:  RepositoryTemplate.Loaded,
        values:    RepositoryTemplate.Values,
    ): Promise<CodeWorkspace> {

        await this.gatekeeper.assert(principal, 'write', request.parentRid);

        const files  = RepositoryTemplate.renderWorkspace(template, values);
        const author = await this.identity.me(principal);
        const rid    = CodeWorkspace.createRid();

        await this.gitRepos.create(rid, {
            author:   { name: author.displayName, email: author.email },
            message:  `Create ${request.name} from the ${template.definition.displayName} template, version ${template.definition.version}`,
            populate: directory => writeFiles(files, directory),
        });

        try {
            const workspace = await this.repository.create(principal, {
                rid,
                name:        request.name,
                description: request.description,
                parentRid:   request.parentRid,
                templateId:  template.definition.id,
            });

            this.log.info(`Created ${rid} from ${template.definition.id} ${template.definition.version}`);

            await this.ci.queueChecksForPush(principal, rid, {});

            return workspace;
        }
        catch (error) {
            await this.gitRepos.remove(rid);

            throw error;
        }
    }



    /**
     * These files committed to the workspace's `main` by the principal, and the commit's checks queued, as a push
     * would: a template's update, a generated file, one deleted. False if they're already as given, so nothing was committed.
     */
    @SecurityGate('write')
    async commitFiles(
        principal: Principal.User,
        rid:       CodeWorkspace.Rid,
        commit:    { message: string; files: Record<string, string | null> },      // null deletes a file
    ): Promise<boolean> {

        const author = await this.identity.me(principal);
        const before = await this.gitRepos.getHeads(rid);

        const committed = await this.gitRepos.commit(rid, {
            author:  { name: author.displayName, email: author.email },
            message: commit.message,
            files:   commit.files,
        });

        if (committed)
            await this.ci.queueChecksForPush(principal, rid, before);

        return committed;
    }



    async get(principal: Principal, rid: CodeWorkspace.Rid): Promise<CodeWorkspace> {
        const workspace = await this.repository.get(principal, rid);

        if (!workspace)
            throw new NotFoundException('Not found');

        return workspace;
    }

    @RequireUserPrincipal('Only users open pages')
    async open(principal: Principal.User, rid: CodeWorkspace.Rid, application: Platform.Application.Id): Promise<CodeWorkspace> {
        const workspace = await this.repository.open(principal, rid, application);

        if (!workspace)
            throw new NotFoundException('Not found');

        return workspace;
    }

    @RequireUserPrincipal('Only users have sessions')
    @SecurityGate('read')
    async openSession(principal: Principal.User, rid: CodeWorkspace.Rid): Promise<string> {
        return this.worker.openSession(rid, principal.userRid);
    }

    @RequireUserPrincipal('Only users have sessions')
    @SecurityGate('read')
    async restartSession(principal: Principal.User, rid: CodeWorkspace.Rid): Promise<string> {
        return this.worker.restartSession(rid, principal.userRid);
    }

    @SecurityGate('read')
    async getSessionCredentials(principal: Principal.Delegate, workspaceRid: CodeWorkspace.Rid): Promise<CodeWorkspace.API.Internal.SessionCredentials.Response> {
        const user = await this.identity.getUser(principal, principal.userRid);

        return {
            token: await this.identity.mintUserToken(principal.userRid, principal.via),
            user:  { name: user.displayName, email: user.email },
        };
    }

    private async getTemplateParams(principal: Principal, request: CodeWorkspace.API.Create.Request): Promise<TemplateParams> {
        const example = request.exampleInputRid
            ? await this.getExamplePaths(principal, request.exampleInputRid, request.parentRid)
            : null;

        return {
            workspaceName: request.name,
            projectName:   CodeWorkspace.Template.getProjectName(request.name),
            packageName:   CodeWorkspace.Template.getPackageName(request.name),
            example,
        };
    }

    private async getExamplePaths(principal: Principal, inputRid: Dataset.Rid, parentRid: Library.Resource.Rid) {
        const input = await this.library.path(principal, inputRid);
        const parent = await this.library.path(principal, parentRid);
        const inputName = input[input.length - 1].name;

        return {
            inputPath:  Library.Resource.getPath(input),
            outputPath: `${Library.Resource.getPath(parent)}/${inputName} (clean)`,
        };
    }
}

async function render(template: WorkspaceTemplate, params: TemplateParams, directory: string): Promise<void> {
    await writeFiles(template.files(params), directory);
    await template.prepare?.(directory);
}

async function writeFiles(files: Record<string, string>, directory: string): Promise<void> {
    for (const [file, contents] of Object.entries(files)) {
        const target = path.join(directory, file);

        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, contents);
    }
}
