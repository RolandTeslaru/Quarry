import * as ExplorationMod from "./Exploration"
import * as ApiMod         from "./api"
import * as McpMod         from "./mcp"

export namespace ObjectExplorer {

    export import Exploration = ExplorationMod.Exploration
    export import API         = ApiMod.API
    export import MCP         = McpMod.MCP
}
