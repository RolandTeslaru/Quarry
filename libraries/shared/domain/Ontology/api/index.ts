import * as ObjectTypeMod from "./object-type"
import * as LinkTypeMod   from "./link-type"
import * as ActionTypeMod from "./action-type"
import * as KineticMod    from "./kinetic"
import * as QueryMod      from "./query"
import * as WayfinderMod  from "./wayfinder"

/** Ontology's HTTP API, at /api/ontology. */
export namespace API {
    export import ObjectType = ObjectTypeMod.ObjectType
    export import LinkType   = LinkTypeMod.LinkType
    export import ActionType = ActionTypeMod.ActionType
    export import Kinetic    = KineticMod.Kinetic
    export import Query      = QueryMod.Query
    export import Wayfinder  = WayfinderMod.Wayfinder
}
