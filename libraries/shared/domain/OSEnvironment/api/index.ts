import * as AudienceNodeMod from "./audience-node"

/** OS Environment's HTTP surface. Nodes have their own (`AudienceNode`); the services that keep environs call its module. */
export namespace API {

    export import AudienceNode = AudienceNodeMod.AudienceNode
}
