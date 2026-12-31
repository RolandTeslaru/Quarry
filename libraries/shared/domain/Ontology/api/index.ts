import * as ObjectTypeMod from "./object-type"
import * as LinkTypeMod   from "./link-type"
import * as ActionTypeMod from "./action-type"
import * as ObjectMod     from "./object"
import * as WayfinderMod  from "./wayfinder"

/** Ontology's HTTP API, at /api/ontology. */
export namespace API {
    export import ObjectType = ObjectTypeMod.ObjectType
    export import LinkType   = LinkTypeMod.LinkType
    export import ActionType = ActionTypeMod.ActionType
    export import Object     = ObjectMod.Object
    export import Wayfinder  = WayfinderMod.Wayfinder
}
