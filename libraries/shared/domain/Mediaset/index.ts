import { Mediaset as Base } from "./Mediaset"
import * as ApiMod     from "./api"
import * as ItemMod    from "./Item"
import * as VersionMod from "./Version"



export namespace Mediaset {

    export import Rid           = Base.Rid
    export import createRid     = Base.createRid
    export import Schema        = Base.Schema
    export import Configuration = Base.Configuration

    export import Item    = ItemMod.Item
    export import Version = VersionMod.Version
    export import API     = ApiMod.API
}
export type Mediaset = Base
