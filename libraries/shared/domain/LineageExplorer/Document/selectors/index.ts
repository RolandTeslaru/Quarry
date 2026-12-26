import { Graph as GraphDomain } from "../../../Graph/Graph"
import { canvasSelectors, type CanvasSelectors } from "./canvas"
import { explorationSelectors, type ExplorationSelectors } from "./exploration"
import { legendSelectors, type LegendSelectors } from "./legend"

export interface LineageExplorerSelectors extends GraphDomain.Document.Selectors {
    canvas:      CanvasSelectors
    exploration: ExplorationSelectors
    legend:      LegendSelectors
}

export const lineageExplorerSelectors: LineageExplorerSelectors = {
    ...GraphDomain.Document.selectors,
    canvas:      canvasSelectors,
    exploration: explorationSelectors,
    legend:      legendSelectors,
}
