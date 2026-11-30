import * as EnvironMod from "./Environ"
import * as ImageMod   from "./Image"
import * as NodeMod    from "./Node"
import * as NodeAPIMod from "./node-api"
import * as ApiMod     from "./api"

/** Containers (environs) run for other services by the nodes, the machines that run them. See docs/design/os-environs.md. */
export namespace OSEnvironment {
    export import Environ = EnvironMod.Environ
    export import Image   = ImageMod.Image
    export import Node    = NodeMod.Node
    export import NodeAPI = NodeAPIMod.NodeAPI

    export import API = ApiMod.API
}
