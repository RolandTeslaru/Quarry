import type { Constellation, Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from './sdk'

type Nodes = ConstellationSDK.Document['nodes']

export const _constellationSelectors_ = {

    hasObject(nodes: Nodes, object: Ontology.Object.Reference): boolean {
        return Object.values(nodes).some(node =>
            node.object.objectTypeRid === object.objectTypeRid &&
            node.object.primaryKey === object.primaryKey
        )
    },



    getObjectTypeRids(nodes: Nodes): Ontology.ObjectType.Rid[] {

        const rids = new Set<Ontology.ObjectType.Rid>()

        for (const node of Object.values(nodes))
            rids.add(node.object.objectTypeRid)

        return [...rids]
    },



    getPlacements(nodes: Nodes): Constellation.Node.Placement[] {
        return Object.values(nodes).map(node => ({
            object:   node.object,
            position: node.position,
        }))
    },
}

export type _ConstellationSDKSelectors = typeof _constellationSelectors_
