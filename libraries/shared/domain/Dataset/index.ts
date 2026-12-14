import { Dataset as Base } from "./Dataset"
import * as McpMod            from "./mcp"
import * as ApiMod            from "./api"
import * as TabularSchemaMod  from "./TabularSchema"
import * as ViewMod           from "./View"
import * as VersionMod        from "./Version"
import * as SignedUrlMod      from "./SignedUrl"
import * as DatasetsOutputMod from "./DatasetsOutput"
import * as DurableEventMod   from "./durable-event"

export namespace Dataset {

    export import Rid            = Base.Rid
    export import Sequence       = Base.Sequence
    export import Schema         = Base.Schema
    export import createRid      = Base.createRid

    export import API            = ApiMod.API
    export import MCP            = McpMod.MCP
    export import TabularSchema  = TabularSchemaMod.TabularSchema
    export import View           = ViewMod.View
    export import Version        = VersionMod.Version
    export import SignedUrl      = SignedUrlMod.SignedUrl
    export import DatasetsOutput = DatasetsOutputMod.DatasetsOutput
    export import DurableEvent   = DurableEventMod.DurableEvent
}
export type Dataset = Base
