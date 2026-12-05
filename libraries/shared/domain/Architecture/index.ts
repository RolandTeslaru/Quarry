import * as SchemaMapMod from "./SchemaMap"
import * as ApiMod       from "./api"

/** Quarry described from its own running parts: for now, its database's tables and how they reference each other. */
export namespace Architecture {
    export import SchemaMap = SchemaMapMod.SchemaMap

    export import API = ApiMod.API
}
