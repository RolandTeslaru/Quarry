import * as ConstellationMod from "./Constellation"
import * as ApiMod           from "./api"

export namespace Constellation {

    export import Rid       = ConstellationMod.Constellation.Rid
    export import createRid = ConstellationMod.Constellation.createRid
    export import Schema    = ConstellationMod.Constellation.Schema

    export import API = ApiMod.API
}
export type Constellation = ConstellationMod.Constellation
