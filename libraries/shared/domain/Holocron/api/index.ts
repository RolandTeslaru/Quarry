import * as GenerationMod from "./generation"

/** Holocron's HTTP API, beside Ontology's at /api/ontology. */
export namespace API {
    /** A running generation job's runtime only. */
    export import Generation = GenerationMod.Generation
}
