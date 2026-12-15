import { Mediaset as Base } from "./Mediaset"
import * as ApiMod       from "./api"
import * as ItemMod      from "./Item"
import * as ThumbnailMod from "./Thumbnail"
import * as VersionMod   from "./Version"
import * as McpMod       from "./mcp"



export namespace Mediaset {

    export import Rid           = Base.Rid
    export import createRid     = Base.createRid
    export import Schema        = Base.Schema
    export import Configuration = Base.Configuration

    export import Item      = ItemMod.Item
    export import Thumbnail = ThumbnailMod.Thumbnail
    export import Version   = VersionMod.Version
    export import API       = ApiMod.API
    export import MCP       = McpMod.MCP
}
export type Mediaset = Base
