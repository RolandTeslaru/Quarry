import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Library, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { FolderService } from '@quarry/platform-kernel/services/Library/services/folder/folder.service';
import { ProjectService } from '@quarry/platform-kernel/services/Library/services/project/project.service';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';

import Tools    = Library.MCP;
import Resource = Library.Resource;



@Injectable()
export class LibraryTools {

    public constructor(
        private readonly library:  LibraryService,
        private readonly projects: ProjectService,
        private readonly folders:  FolderService,
        private readonly trash:    TrashService,
    ) {}



    // ── Browsing ─────────────────────────────────────────────────────────────────────────────────────────────────────

    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_list_projects'),
        description:  'List the projects you can see. Use a project RID with quarry_library_tree.',
        inputSchema:  Tools.ListProjects.Request,
        outputSchema: Tools.ListProjects.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listProjects(
        request: Tools.ListProjects.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListProjects.Response> {

        const projects              = await this.projects.list(principal);
        const { items, nextOffset } = MCP.Page.select(projects, request);

        return {
            projects: items.map(getEntry),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_get'),
        description:  'Get a project or folder’s Library details by path or RID.',
        inputSchema:  Tools.Get.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const { reference } = request;

        const rid      = await this.library.resolveReference(principal, reference, Tools.ContainerRid);
        const resource = await this.library.get(principal, rid);

        return getContainer(resource);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_list_children'),
        description:  'List immediate children. Pass a child folder RID to browse deeper.',
        inputSchema:  Tools.ListChildren.Request,
        outputSchema: Tools.ListChildren.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listChildren(
        request: Tools.ListChildren.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListChildren.Response> {

        const children              = await this.library.children(principal, request.rid);
        const { items, nextOffset } = MCP.Page.select(children, request);

        return {
            children: items.map(getEntry),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_tree'),
        description:  'List visible descendants with absolute paths and RIDs. Depth defaults to 4. Filter by type, e.g. dataset.',
        inputSchema:  Tools.Tree.Request,
        outputSchema: Tools.Tree.Response,
        annotations:  { readOnlyHint: true },
    })
    public async tree(
        request: Tools.Tree.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Tree.Response> {

        const { rid, depth, type, offset, limit } = request;

        const rows = await this.library.getTree(principal, rid, depth, type, offset, limit + 1);

        return {
            items:      rows.slice(0, limit),
            nextOffset: rows.length > limit ? offset + limit : null,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_resolve'),
        description:  'Look up any resource by path or RID. Returns its absolute path, RID, type and description.',
        inputSchema:  Tools.Resolve.Request,
        outputSchema: Tools.Resolve.Response,
        annotations:  { readOnlyHint: true },
    })
    public async resolve(
        request: Tools.Resolve.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Resolve.Response> {

        const { reference } = request;

        const rid      = await this.library.resolveReference(principal, reference, Resource.Rid);
        const resource = await this.library.get(principal, rid);
        const path     = await this.library.path(principal, rid);

        return {
            ...getEntry(resource),
            path:        Resource.getPath(path),
            description: resource.description,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_lineage_trace'),
        description:  'Follow dependencies upstream or downstream from a path or RID. Returns edges and their producers.',
        inputSchema:  Tools.Lineage.Request,
        outputSchema: Tools.Lineage.Response,
        annotations:  { readOnlyHint: true },
    })
    public async trace(
        request: Tools.Lineage.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Lineage.Response> {

        const { reference, branch, direction, depth } = request;

        const rid  = await this.library.resolveReference(principal, reference, Resource.Rid);
        const walk = {
            depth,
            includeTrashed: false,
        };

        const graph = direction === 'upstream'
            ? await this.library.lineage.getUpstream(principal, rid, branch, walk)
            : await this.library.lineage.getDownstream(principal, rid, branch, walk);

        const { items, nextOffset } = MCP.Page.select(graph.edges, request);

        return {
            edges: items.map(edge => ({
                upstream:      getEntry(graph.resources[edge.upstreamRid]),
                downstream:    getEntry(graph.resources[edge.downstreamRid]),
                declaredByRid: edge.declaredByRid,
            })),
            nextOffset,
        };
    }



    // ── Organizing ───────────────────────────────────────────────────────────────────────────────────────────────────

    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_create_project'),
        description:  'Create a top-level project as a workspace admin.',
        inputSchema:  Tools.CreateProject.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { destructiveHint: false },
    })
    public async createProject(
        request: Tools.CreateProject.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const project = await this.projects.create(principal, request);

        return getContainer(project);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_create_folder'),
        description:  'Create a folder under a project or folder using its parentRid.',
        inputSchema:  Tools.CreateFolder.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { destructiveHint: false },
    })
    public async createFolder(
        request: Tools.CreateFolder.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const folder = await this.folders.create(principal, request);

        return getContainer(folder);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_rename'),
        description:  'Rename a resource by path or RID. References using the old path will need updating.',
        inputSchema:  Tools.Rename.Request,
        outputSchema: Tools.Rename.Response,
    })
    public async rename(
        request: Tools.Rename.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Rename.Response> {

        const { reference, name } = request;

        const rid = await this.library.resolveReference(principal, reference, Resource.Rid);

        await this.library.rename(principal, rid, name);

        return {
            rid,
            name,
        };
    }



    // ── Trash ────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_trash_impact'),
        description:  'Before trashing, count visible resources in the subtree and list downstream resources that may break.',
        inputSchema:  Tools.Impact.Request,
        outputSchema: Tools.Impact.Response,
        annotations:  { readOnlyHint: true },
    })
    public async getImpact(
        request: Tools.Impact.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Impact.Response> {

        const { reference } = request;

        const rid = await this.library.resolveReference(principal, reference, Resource.Rid);

        const { resources, broken } = await this.trash.getImpact(principal, [rid]);
        const { items, nextOffset } = MCP.Page.select(broken, request);

        return {
            resourceCount: resources.length,
            affectedCount: broken.length,
            downstream:    items.map(getEntry),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_trash'),
        description:  'Move one resource and its subtree to Trash. Check quarry_library_trash_impact first. '
                    + `Keep the returned RID for restore. Trash retention is ${Resource.TRASH_RETENTION_DAYS} days.`,
        inputSchema:  Tools.Trash.Request,
        outputSchema: Tools.Trash.Response,
        annotations:  { destructiveHint: true },
    })
    public async moveToTrash(
        request: Tools.Trash.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Trash.Response> {

        const { reference } = request;

        const rid = await this.library.resolveReference(principal, reference, Resource.Rid);

        await this.library.trash(principal, rid);

        return { rid };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_list_trash'),
        description:  'Find restorable Library entries by name and RID, newest first. Children follow their parent.',
        inputSchema:  Tools.ListTrash.Request,
        outputSchema: Tools.ListTrash.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listTrash(
        request: Tools.ListTrash.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListTrash.Response> {

        const resources             = await this.trash.list(principal);
        const { items, nextOffset } = MCP.Page.select(resources, request);

        return {
            items: items.map(getEntry),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_restore'),
        description:  'Restore a trashed resource by its RID to its previous location.',
        inputSchema:  Tools.Restore.Request,
        outputSchema: Tools.Restore.Response,
        annotations:  { destructiveHint: false },
    })
    public async restore(
        request: Tools.Restore.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Restore.Response> {

        const { rid } = request;

        await this.trash.restore(principal, [rid]);

        return { rid };
    }
}



function getEntry(resource: Resource.Base) {
    return {
        rid:  resource.rid,
        type: resource.type,
        name: resource.name,
    };
}



function getContainer(resource: Resource.Base): Tools.Get.Response {
    return {
        ...getEntry(resource),
        description: resource.description,
    };
}
