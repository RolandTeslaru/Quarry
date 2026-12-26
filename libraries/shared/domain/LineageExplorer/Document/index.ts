import type { Resource } from "../../Library/Resource"
import type { LinkType } from "../../Ontology/LinkType"
import type { ObjectType } from "../../Ontology/ObjectType"
import type { Graph as GraphDomain } from "../../Graph/Graph"
import type { Exploration } from "../Exploration"
import type { Legend } from "../Legend"
import { Graph } from "../Graph"
import { lineageExplorerReducers, type LineageExplorerReducers } from "./reducers"
import { lineageExplorerSelectors, type LineageExplorerSelectors } from "./selectors"

/** An open exploration being edited: its graph, plus what saving it needs. */
export interface Document extends GraphDomain.Document<Graph.Node, Graph.Edge> {
    /** The exploration as last saved. Its branch is the document's, below: switching branches is an edit. */
    exploration: Omit<Exploration.Meta, "branch">

    /** Saved nodes this viewer can't see: they go back with every save, or saving would delete them for everyone. */
    hiddenNodes: Exploration["nodes"]

    legend: Legend

    edgeType: Exploration["edgeType"]

    /** The branch the edges are read on. */
    branch: Exploration["branch"]

    /** What the Ontology says of the types among the nodes. Read with the edges, never saved. */
    definitions: Document.Definitions

    /** The selected nodes. Never saved, and selecting isn't an edit. */
    selection: Graph.Node.Rid[]

    reducers:  Document.Reducers
    selectors: Document.Selectors
}

export namespace Document {

    export type Reducers  = LineageExplorerReducers
    export type Selectors = LineageExplorerSelectors

    export const reducers  = lineageExplorerReducers
    export const selectors = lineageExplorerSelectors

    export interface Definitions {
        /** Their icons and colours. */
        objectTypes: Record<ObjectType.Rid, ObjectType.Meta>

        /** Which object types each one joins. */
        linkTypes: Record<Resource.Rid, LinkType>
    }

    /** Which way to read lineage from a node: what feeds it, or what it feeds. */
    export type Direction = "upstream" | "downstream"

    export function create(exploration: Exploration, graph: Graph, definitions: Definitions): Document {
        const { nodes, legend, edgeType, branch, ...meta } = exploration

        const hiddenNodes: Exploration["nodes"] = {}

        for (const rid of Object.keys(nodes) as Resource.Rid[])
            if (!(Graph.Node.getRid(rid) in graph.nodes))
                hiddenNodes[rid] = nodes[rid]

        return {
            nodes:       graph.nodes,
            edges:       graph.edges,
            isDirty:     false,
            exploration: meta,
            hiddenNodes,
            legend,
            edgeType,
            branch,
            definitions,
            selection:   [],
            reducers,
            selectors,
        }
    }
}
