import * as ObjectTypeMod from "./object-type"
import * as LinkTypeMod   from "./link-type"
import * as RuntimeMod    from "./runtime"

/** The Ontology service's HTTP API, through the main server's proxy at /api/ontology. */
export namespace API {
    export import ObjectType = ObjectTypeMod.ObjectType
    export import LinkType   = LinkTypeMod.LinkType
    /** A running index job's runtime only. */
    export import Runtime    = RuntimeMod.Runtime
}
