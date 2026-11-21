import * as GenerationMod from "./generation"
import * as IndexationMod from "./indexation"

/** Holocron's HTTP API, beside Ontology's at /api/ontology. */
export namespace API {
    /** A running generation job's runtime only. */
    export import Generation = GenerationMod.Generation
    /** Users with write on the object type. */
    export import Indexation = IndexationMod.Indexation
}
