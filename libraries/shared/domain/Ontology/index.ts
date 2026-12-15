import * as OntologyMod     from "./Ontology"
import * as ObjectTypeMod   from "./ObjectType"
import * as ObjectMod       from "./Object"
import * as PropertyMod     from "./Property"
import * as LinkTypeMod     from "./LinkType"
import * as ActionTypeMod   from "./ActionType"
import * as EditMod         from "./Edit"
import * as GenerationMod   from "./Generation"
import * as ValidationMod   from "./Validation"
import * as NamingMod       from "./Naming"
import * as DurableEventMod from "./durable-event"
import * as ApiMod          from "./api"
import * as McpMod          from "./mcp"

/** Quarry's model of the world on top of datasets: its types (docs/design/ontology.md). One ontology per deployment. */
export namespace Ontology {
    export import Rid         = OntologyMod.Ontology.Rid
    export import DEFAULT_RID = OntologyMod.Ontology.DEFAULT_RID
    export import Schema      = OntologyMod.Ontology.Schema

    export import ObjectType = ObjectTypeMod.ObjectType
    export import Object     = ObjectMod.Object
    export import Property   = PropertyMod.Property
    export import LinkType   = LinkTypeMod.LinkType
    export import ActionType = ActionTypeMod.ActionType
    export import Edit       = EditMod.Edit
    export import Generation = GenerationMod.Generation
    export import Validation = ValidationMod.Validation
    export import Naming     = NamingMod.Naming

    export import DurableEvent = DurableEventMod.DurableEvent
    export import API          = ApiMod.API
    export import MCP          = McpMod.MCP
}
export type Ontology = OntologyMod.Ontology
