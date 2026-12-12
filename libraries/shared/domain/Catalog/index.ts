import * as TransactionMod    from "./Transaction"
import * as TabularSchemaMod  from "./TabularSchema"
import * as SweepMod          from "./sweep"
import * as ApiMod            from "./api"
import * as McpMod            from "./mcp"
import * as SignedUrlMod      from "./SignedUrl"
import * as DurableEventMod   from "./durable-event"
import * as DatasetsOutputMod from "./DatasetsOutput"
import * as VersionMod        from "./Version"
import * as ViewMod           from "./View"

/** The service behind datasets (Foundry's Catalog): their transactions, versions, schemas and API. `Dataset` is its own namespace. */
export namespace Catalog {
    export import Transaction    = TransactionMod.Transaction
    export import TabularSchema  = TabularSchemaMod.TabularSchema
    export import SignedUrl      = SignedUrlMod.SignedUrl
    export import DatasetsOutput = DatasetsOutputMod.DatasetsOutput
    export import Version        = VersionMod.Version
    export import View           = ViewMod.View

    export import API          = ApiMod.API
    export import MCP          = McpMod.MCP
    export import Sweep        = SweepMod.Sweep
    export import DurableEvent = DurableEventMod.DurableEvent
}
