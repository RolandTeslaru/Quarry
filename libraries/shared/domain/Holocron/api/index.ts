import * as IndexationMod from "./indexation"

/** Holocron's HTTP API, beside Ontology's at /api/ontology. */
export namespace API {
    /** Users with write on the object type. */
    export import Indexation = IndexationMod.Indexation
}
