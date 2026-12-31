import * as OntologyMod     from "./Ontology"
import * as ViewMod         from "./View"
import * as ObjectTypeMod   from "./ObjectType"
import * as ObjectMod       from "./Object"
import * as PropertyMod     from "./Property"
import * as LinkTypeMod     from "./LinkType"
import * as LinkMod         from "./Link"
import * as ChainMod        from "./Chain"
import * as ActionTypeMod   from "./ActionType"
import * as EditMod         from "./Edit"
import * as GenerationMod   from "./Generation"
import * as SweepMod        from "./Sweep"
import * as ValidationMod   from "./Validation"
import * as NamingMod       from "./Naming"
import * as DurableEventMod from "./durable-event"
import * as ApiMod          from "./api"
import * as McpMod          from "./mcp"
import * as QuicksearchMod  from "./Quicksearch"
import * as QueryMod        from "./Query"
import * as WayfinderMod    from "./Wayfinder"

/** Quarry's model of the world on top of datasets: its types (docs/design/ontology.md). One ontology per deployment. */
export namespace Ontology {
    export import Rid         = OntologyMod.Ontology.Rid
    export import DEFAULT_RID = OntologyMod.Ontology.DEFAULT_RID
    export import Schema      = OntologyMod.Ontology.Schema

    export import View       = ViewMod.View
    export import ObjectType = ObjectTypeMod.ObjectType
    export import Object     = ObjectMod.Object
    export import Property   = PropertyMod.Property
    export import LinkType   = LinkTypeMod.LinkType
    export import Link       = LinkMod.Link
    export import Chain      = ChainMod.Chain
    export import ActionType = ActionTypeMod.ActionType
    export import Edit       = EditMod.Edit
    export import Generation = GenerationMod.Generation
    export import Sweep      = SweepMod.Sweep
    export import Validation = ValidationMod.Validation
    export import Naming     = NamingMod.Naming

    export import Quicksearch = QuicksearchMod.Quicksearch
    export import Query       = QueryMod.Query
    export import Wayfinder   = WayfinderMod.Wayfinder

    export import DurableEvent = DurableEventMod.DurableEvent
    export import API          = ApiMod.API
    export import MCP          = McpMod.MCP
}
export type Ontology = OntologyMod.Ontology
