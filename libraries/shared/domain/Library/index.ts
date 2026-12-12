import * as ResourceMod from "./Resource"
import * as ProjectMod  from "./Project"
import * as FolderMod   from "./Folder"
import * as LineageMod  from "./Lineage"
import * as SweepMod    from "./sweep"
import * as ApiMod      from "./api"
import * as McpMod      from "./mcp"

/** The Library — Quarry's file system (Foundry's Compass). */
export namespace Library {
    export import Resource = ResourceMod.Resource
    export import Project  = ProjectMod.Project
    export import Folder   = FolderMod.Folder
    export import Lineage  = LineageMod.Lineage
    export import Sweep    = SweepMod.Sweep

    export import API = ApiMod.API
    export import MCP = McpMod.MCP
}
