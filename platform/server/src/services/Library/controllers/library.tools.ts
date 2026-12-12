import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Library, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { issueHandle, ResolveHandle } from '@quarry/platform-kernel/infra/mcp/handle';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ProjectService } from '@quarry/platform-kernel/services/Library/services/project/project.service';

import Tools    = Library.MCP;
import Resource = Library.Resource;


@Injectable()
export class LibraryTools {

    public constructor(
        private readonly library:  LibraryService,
        private readonly projects: ProjectService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_list_projects'),
        description:  'List the projects you can see. Open a project by absolute path or RID with quarry_library_open.',
        outputSchema: Tools.ListProjects.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listProjects(
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListProjects.Response> {

        const projects = await this.projects.list(principal);

        return { projects: projects.map(getEntry) };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_open'),
        description:  'Open a project or folder by path or RID and record the visit. '
                    + 'Use the handle with quarry_library_list_children. '
                    + `The handle expires after ${MCP.Handle.LIFETIME_MINUTES} minutes.`,
        inputSchema:  Tools.Open.Request,
        outputSchema: Tools.Open.Response,
    })
    public async open(
        request: Tools.Open.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Open.Response> {

        const { reference } = request;

        const rid      = await this.library.resolveReference(principal, reference, Tools.ContainerRid);
        const resource = await this.library.open(principal, rid, 'mcp');
        const handle   = await issueHandle(principal, rid);

        return {
            handle,
            type:        resource.type,
            name:        resource.name,
            description: resource.description,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_library_list_children'),
        description:  'List immediate children. Open a folder by absolute path or RID to browse deeper.',
        inputSchema:  Tools.ListChildren.Request,
        outputSchema: Tools.ListChildren.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listChildren(
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle(Resource.CONTAINERS) rid: Tools.ContainerRid,
    ): Promise<Tools.ListChildren.Response> {

        const children = await this.library.children(principal, rid);

        return { children: children.map(getEntry) };
    }
}



function getEntry(resource: Resource.Base) {
    return {
        rid:  resource.rid,
        type: resource.type,
        name: resource.name,
    };
}
