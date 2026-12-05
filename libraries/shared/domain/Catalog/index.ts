import * as TransactionMod    from "./Transaction"
import * as TabularSchemaMod  from "./TabularSchema"
import * as SweepMod          from "./sweep"
import * as ApiMod            from "./api"
import * as SignedUrlMod      from "./SignedUrl"
import * as DurableEventMod   from "./durable-event"
import * as DatasetsOutputMod from "./DatasetsOutput"

/** The service behind datasets (Foundry's Catalog): their transactions, schemas and API. `Dataset` is its own namespace. */
export namespace Catalog {
    export import Transaction    = TransactionMod.Transaction
    export import TabularSchema  = TabularSchemaMod.TabularSchema
    export import SignedUrl      = SignedUrlMod.SignedUrl
    export import DatasetsOutput = DatasetsOutputMod.DatasetsOutput

    export import API          = ApiMod.API
    export import Sweep        = SweepMod.Sweep
    export import DurableEvent = DurableEventMod.DurableEvent
}
