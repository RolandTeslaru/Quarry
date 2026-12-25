import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { CodeWorkspace, type Dataset, type Identity, Library, type Platform } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { CodeWorkspaceRepository } from './code-workspace.repository';
import { CIService } from './services/ci/ci.service';
import { GitRepos } from './services/git/git-repos';
import { IDESessionService } from './services/ide-session/ide-session.service';
import { PublisherService } from './services/publisher/publisher.service';
import { TEMPLATE_DIRECTORIES } from './templates';
import { RepositoryTemplate } from '@quarry/shared/server/repository-template';

import API      = CodeWorkspace.API;
import Resource = Library.Resource;
import Template = CodeWorkspace.Template;

const CODE_WORKSPACE = Principal.SELF('code-workspace');

const run = promisify(execFile);

/** Locking resolves against PyPI; past this the create fails rather than hang. */
const UV_LOCK_TIMEOUT_MS = 120_000;

/**
 * Code Workspaces — library resources, each a bare Git repository of
 * transforms (docs/design/transforms.md).
 *
 *   discover  see it exists
 *   read      open it (an IDE session — previews run in it: IDESessionService), clone it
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
        public readonly ci:          CIService,
        public readonly ideSessions: IDESessionService,

        private readonly gatekeeper: GatekeeperService,
        private readonly identity:   IdentityService,
        private readonly library:    LibraryService,
        private readonly gitRepos:   GitRepos,
        private readonly publisher:  PublisherService,
        private readonly repository: CodeWorkspaceRepository,
    ) {}



    public async getTemplates(): Promise<Record<Template.Id, Template>> {
        const templates: Record<Template.Id, Template> = {};

        for (const id of Object.keys(TEMPLATE_DIRECTORIES)) {
            const { definition } = await this.getTemplate(id);

            templates[id] = { id, displayName: definition.displayName, description: definition.description };
        }

        return templates;
    }



    public async getTemplate(id: Template.Id): Promise<RepositoryTemplate.Loaded> {
        const directory = TEMPLATE_DIRECTORIES[id];

        if (!directory)
            throw new BadRequestException(`Unknown template '${id}'`);

        return RepositoryTemplate.load(directory);
    }



    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {
        return this.repository.list(principal, request);
    }



    public async create(principal: Principal.User, request: API.Create.Request): Promise<CodeWorkspace> {
        const template = await this.getTemplate(request.templateId);

        await this.gatekeeper.assert(principal, 'write', request.parentRid);

        const files  = await this.getTemplateFiles(principal, template, request);
        const author = await this.identity.me(principal);
        const rid = CodeWorkspace.createRid();

        await this.gitRepos.create(rid, {
            author:   { name: author.displayName, email: author.email },
            message:  `Create ${request.name} from the ${template.definition.displayName} template`,
            populate: directory => writeLockedFiles(files, directory),
        });

        try {
            const workspace = await this.repository.create(principal, {
                rid,
                name:        request.name,
                description: request.description,
                parentRid:   request.parentRid,
                templateId:  template.definition.id,
            });

            this.log.info(`Created ${rid} from ${template.definition.id}`);

            await this.ci.queueChecksForPush(principal, rid, {});

            return workspace;
        }
        catch (error) {
            await this.gitRepos.remove(rid);

            throw error;
        }
    }



    // A workspace whose first commit is a repository template's workspace files, rendered with these values: what
    // another application keeps its own code in (Holocron's pipelines). Like create, write on the parent first.
    public async createFromRepositoryTemplate(
        principal: Principal.User,
        request:   Pick<API.Create.Request, 'name' | 'description' | 'parentRid'>,
        template:  RepositoryTemplate.Loaded,
        values:    RepositoryTemplate.Values,
    ): Promise<CodeWorkspace> {

        await this.gatekeeper.assert(principal, 'write', request.parentRid);

        const { displayName, version } = template.definition;

        const files  = RepositoryTemplate.renderWorkspace(template, values);
        const author = await this.identity.me(principal);
        const rid    = CodeWorkspace.createRid();

        await this.gitRepos.create(rid, {
            author:   { name: author.displayName, email: author.email },
            message:  `Create ${request.name} from the ${displayName} template, version ${version}`,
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



    // These files committed to the workspace's `main` by the principal, and the commit's checks queued, as a push
    // would: a template's update, a generated file, one deleted. False if they're already as given, so nothing was
    // committed.
    @SecurityGate('write')
    public async commitFiles(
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



    public async get(principal: Principal, rid: CodeWorkspace.Rid): Promise<CodeWorkspace> {
        const workspace = await this.repository.get(principal, rid);

        if (!workspace)
            throw new NotFoundException('Not found');

        return workspace;
    }



    @RequireUserPrincipal('Only users open pages')
    public async open(
        principal:   Principal.User,
        rid:         CodeWorkspace.Rid,
        application: Platform.Application.Id,
    ): Promise<CodeWorkspace> {
        const workspace = await this.repository.open(principal, rid, application);

        if (!workspace)
            throw new NotFoundException('Not found');

        return workspace;
    }



    // The template's workspace files, and its example (the one instance) when the request names an input for it.
    private async getTemplateFiles(
        principal: Principal,
        template:  RepositoryTemplate.Loaded,
        request:   API.Create.Request,
    ): Promise<RepositoryTemplate.Files> {

        const { name, parentRid, exampleInputRid } = request;
        const packageName = Template.getPackageName(name);

        const workspace = RepositoryTemplate.renderWorkspace(template, {
            WORKSPACE_NAME: name,
            PROJECT_NAME:   Template.getProjectName(name),
            PACKAGE_NAME:   packageName,
        });

        if (!exampleInputRid)
            return workspace;

        const example = await this.getExamplePaths(principal, exampleInputRid, parentRid);

        const instance = RepositoryTemplate.renderInstance(template, {
            PACKAGE_NAME: packageName,
            INPUT_PATH:   pythonString(example.inputPath),
            OUTPUT_PATH:  pythonString(example.outputPath),
        });

        return { ...workspace, ...instance };
    }



    private async getExamplePaths(principal: Principal, inputRid: Dataset.Rid, parentRid: Resource.Rid) {
        const input = await this.library.path(principal, inputRid);
        const parent = await this.library.path(principal, parentRid);
        const inputName = input[input.length - 1].name;

        return {
            inputPath:  Resource.getPath(input),
            outputPath: `${Resource.getPath(parent)}/${inputName} (clean)`,
        };
    }



    // Everything outside Postgres first, the row last: a crash leaves the row for the rerun. A check running meanwhile
    // finds its run gone and stops, as a canceled one does; a trashed workspace can't publish what it finishes.
    @Purges('workspace')
    private async purge(rid: CodeWorkspace.Rid): Promise<void> {
        await this.ideSessions.deleteAll(rid);
        await this.gitRepos.remove(rid);
        await this.publisher.unpublish(CODE_WORKSPACE, rid);
        await this.repository.delete(CODE_WORKSPACE, rid);
    }
}

// Every template a user picks is a uv project: its lock resolved when it's created.
async function writeLockedFiles(files: RepositoryTemplate.Files, directory: string): Promise<void> {
    await writeFiles(files, directory);
    await run(process.env.QUARRY_UV_BIN ?? 'uv', ['lock', '--directory', directory], { timeout: UV_LOCK_TIMEOUT_MS });
}

/** A Python string literal — library paths can hold quotes. */
function pythonString(value: string): string {
    return JSON.stringify(value);
}

async function writeFiles(files: Record<string, string>, directory: string): Promise<void> {
    for (const [file, contents] of Object.entries(files)) {
        const target = path.join(directory, file);

        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, contents);
    }
}
