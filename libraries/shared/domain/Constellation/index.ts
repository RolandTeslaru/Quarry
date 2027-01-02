import * as ConstellationMod from "./Constellation"
import * as ApiMod           from "./api"
import * as McpMod           from "./mcp"

export namespace Constellation {

    export import Rid        = ConstellationMod.Constellation.Rid
    export import createRid  = ConstellationMod.Constellation.createRid
    export import Node       = ConstellationMod.Constellation.Node
    export import Appearance = ConstellationMod.Constellation.Appearance
    export import Meta       = ConstellationMod.Constellation.Meta
    export import Schema     = ConstellationMod.Constellation.Schema

    export import API = ApiMod.API
    export import MCP = McpMod.MCP
}
export type Constellation = ConstellationMod.Constellation
