import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { CodeWorkspace, Foundations, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { issueHandle, ResolveHandle } from '@quarry/platform-kernel/infra/mcp/handle';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ForgeService } from '@quarry/forge-microservice';
import { CodeWorkspaceService } from '../code-workspace.service';
import { IDESession } from '../domain/ide-session';

import Tools = CodeWorkspace.MCP;



@Injectable()
export class CodeWorkspaceTools {

    public constructor(
        private readonly workspaces: CodeWorkspaceService,
        private readonly library:    LibraryService,
        private readonly forge:      ForgeService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_workspace_create'),
        description:  'Create a Git-backed Code Workspace in a project or folder. templateId selects the initial files. '
                    + 'Use quarry_workspace_open with the returned RID to start editing.',
        inputSchema:  Tools.Create.Request,
        outputSchema: Tools.Create.Response,
    })
    public async create(
        request: Tools.Create.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Create.Response> {

        const { rid, name, templateId } = await this.workspaces.create(principal, request);

        return {
            rid,
            name,
            templateId,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_workspace_open'),
        description:  'Start or resume VS Code by workspace RID or Library path. Returns the original templateId '
                    + 'and a handle to your live Git checkout, including saved uncommitted changes. '
                    + 'Opening can take a minute.',
        inputSchema:  Tools.Open.Request,
        outputSchema: Tools.Open.Response,
    })
    public async open(
        request: Tools.Open.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Open.Response> {

        const { reference } = request;

        const rid = await this.library.resolveReference(principal, reference, CodeWorkspace.Rid);

        const { name, templateId } = await this.workspaces.open(principal, rid, 'mcp');

        await this.workspaces.ideSessions.open(principal, rid);

        const handle = await issueHandle(principal, rid);

        return {
            handle,
            rid,
            name,
            templateId,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_workspace_exec_command'),
        description:  'Run Bash in your live IDE checkout at /workspace/repo with your terminal permissions. '
                    + 'Fresh shell per call. Use Git to commit or push when requested. Avoid printing secrets. '
                    + `Defaults to ${Tools.ExecCommand.DEFAULT_TIMEOUT_SECONDS}s. `
                    + `Captures up to ${Tools.ExecCommand.MAX_OUTPUT_BYTES} bytes per stream.`,
        inputSchema:  Tools.ExecCommand.Request,
        outputSchema: Tools.ExecCommand.Response,
        annotations:  { destructiveHint: true },
    })
    public execCommand(
        request: Tools.ExecCommand.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle('workspace') rid: CodeWorkspace.Rid,
    ): Promise<Tools.ExecCommand.Response> {

        const { command, timeoutSeconds } = request;

        return this.workspaces.ideSessions.exec(principal, rid, {
            command:        ['env', '-C', IDESession.REPOSITORY, 'bash', '-s'],
            stdin:          command,
            maxOutputBytes: Tools.ExecCommand.MAX_OUTPUT_BYTES,
            timeoutScope:   'process',
            timeoutSeconds,
        });
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_workspace_apply_patch'),
        description:  'Apply a unified diff with git apply to the live IDE working tree. Leaves edits unstaged. '
                    + 'Check exitCode and review with git diff before committing.',
        inputSchema:  Tools.ApplyPatch.Request,
        outputSchema: Tools.ApplyPatch.Response,
        annotations:  { destructiveHint: true },
    })
    public applyPatch(
        request: Tools.ApplyPatch.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle('workspace') rid: CodeWorkspace.Rid,
    ): Promise<Tools.ApplyPatch.Response> {

        const { patch } = request;

        return this.workspaces.ideSessions.exec(principal, rid, {
            command:        ['git', '-C', IDESession.REPOSITORY, 'apply', '--stat', '--apply', '-'],
            stdin:          patch,
            maxOutputBytes: Tools.ExecCommand.MAX_OUTPUT_BYTES,
            timeoutScope:   'process',
            timeoutSeconds: Tools.ExecCommand.DEFAULT_TIMEOUT_SECONDS,
        });
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_workspace_list_checks'),
        description:  'List recent workspace CI runs with branch, commit, failed step and publication status. '
                    + 'Pass nextBefore as before for older checks.',
        inputSchema:  Tools.ListChecks.Request,
        outputSchema: Tools.ListChecks.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listChecks(
        request: Tools.ListChecks.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle('workspace') rid: CodeWorkspace.Rid,
    ): Promise<Tools.ListChecks.Response> {

        const { checkRuns, nextBefore } = await this.workspaces.ci.listCheckRuns(principal, rid, request);

        return {
            checks: checkRuns.map(run => ({
                rid:        run.rid,
                branch:     run.branch,
                commit:     run.commit,
                status:     run.status,
                published:  run.published,
                failedStep: run.failure?.step ?? null,
                createdAt:  run.createdAt.toISOString(),
            })),
            nextBefore,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_workspace_list_transforms'),
        description:  'For workspaces that publish transforms, list the current transforms on main with their '
                    + 'commits and input and output RIDs. Use output RIDs in quarry_forge_start_build.',
        inputSchema:  Tools.ListTransforms.Request,
        outputSchema: Tools.ListTransforms.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listTransforms(
        request: Tools.ListTransforms.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle('workspace') rid: CodeWorkspace.Rid,
    ): Promise<Tools.ListTransforms.Response> {

        const recipes = await this.forge.recipes.listCurrentByProducer(principal, rid, Foundations.MAIN_BRANCH);
        const { items, nextOffset } = MCP.Page.select(recipes, request);

        const transforms: Tools.ListTransforms.Response['transforms'] = [];

        for (const { rid, runtimeConfig } of items) {
            if (runtimeConfig.type !== 'code-workspace')
                continue;

            transforms.push({
                recipeRid: rid,
                commit:    runtimeConfig.commit,
                name:      runtimeConfig.transform,
                inputs:    runtimeConfig.inputMapping,
                outputs:   runtimeConfig.outputMapping,
            });
        }

        return {
            transforms,
            nextOffset,
        };
    }
}
