import { createRef } from 'react'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { temporal } from 'zundo'
import type { ReactFlowInstance } from '@xyflow/react'
import { type Graph, LineageExplorer } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { BaseSDK } from '../core/BaseSDK'
import { LineageExplorerActions } from './actions'
import { _createLineageExplorerDialogs_, type _LineageExplorerSDKDialogs } from './dialogs'
import type { EdgeDriver } from './ui/Canvas/drivers'
import type { NodeDriver } from './ui/Canvas/Node'

// Snapshots share everything unchanged (Immer), so a long history stays cheap.
const HISTORY_LIMIT = 50

type Step = Pick<LineageExplorerSDK.State, 'document'>

@SDK('LineageExplorer')
export class LineageExplorerSDKImpl extends BaseSDK<LineageExplorerSDK.State> {

    private readonly store = createWithEqualityFn(
        temporal(
            immer<LineageExplorerSDK.State>(() => ({
                document:     null,
                expandedFrom: null,
            })),
            {
                limit:      HISTORY_LIMIT,
                partialize: state => ({ document: state.document }),
                equality:   hasSameContent,
            },
        ),
        shallow,
    )

    public readonly useStore: BaseSDK.Store<LineageExplorerSDK.State> = this.store

    /** Undo history: whole documents. Read with zustand's `useStoreWithEqualityFn(LineageExplorerSDK.history, …)`. */
    public readonly history = this.store.temporal

    // Mutable, not reactive: what the canvas hands over, read in actions.
    public readonly runtime = {
        canvas:    createRef<HTMLDivElement>(),
        // The part of the canvas that nothing covers, which the graph is fitted into.
        viewport:  createRef<HTMLDivElement>(),
        reactFlow: null as ReactFlowInstance<NodeDriver, EdgeDriver> | null,
    }

    public readonly selectors: LineageExplorerSDK.Selectors = LineageExplorer.Document.selectors

    public readonly reducers: LineageExplorerSDK.Reducers = LineageExplorer.Document.reducers

    public readonly actions: LineageExplorerSDK.Actions = new LineageExplorerActions(this)

    public readonly dialogs: LineageExplorerSDK.Dialogs = _createLineageExplorerDialogs_()

    public override readonly query = {
        /** Every list of explorations: the key prefix to invalidate after a write. */
        explorations: {
            queryKey: ['lineage-explorer', 'explorations'] as const,
        },

        exploration: {
            /** A page of the explorations the user can see, as metas. The last page stays until the next one is in. */
            list: (request: LineageExplorer.API.Exploration.List.Request) => ({
                queryKey:        ['lineage-explorer', 'explorations', 'page', request] as const,
                queryFn:         () => this.actions.exploration.list(request),
                staleTime:       0,
                placeholderData: keepPreviousData,
            }),
        },
    }

    /** The open exploration's document. Its page renders, and its actions run, only while one is open. */
    public get document(): LineageExplorer.Document {
        const document = this.state.document

        if (!document)
            throw new Error('No exploration is open')

        return document
    }

    /** Every edit goes through here, so every edit is autosaved. */
    public setDocument(recipe: (document: LineageExplorer.Document) => void): void {
        const previous = this.state

        this.setState(state => {
            if (!state.document)
                throw new Error('No exploration is open')

            recipe(state.document)
        })

        if (!hasSameContent(previous, this.state))
            this.actions.exploration.scheduleSave()
    }

    // `const`, so a selector returning `[a, b]` is typed as that tuple, not as an array of either.
    public useDocument<const Selected>(selector: (document: LineageExplorer.Document) => Selected): Selected {
        return this.useStore(state => {
            if (!state.document)
                throw new Error('No exploration is open')

            return selector(state.document)
        })
    }

    /** What the canvas has measured, for placing nodes; before it has, every node is at its estimated size. */
    public getNodeSizes(): Graph.Document.Sizes {
        const sizes: Graph.Document.Sizes = {}

        if (!this.runtime.reactFlow)
            return sizes

        for (const node of this.runtime.reactFlow.getNodes()) {
            if (!node.measured?.width || !node.measured.height)
                continue

            sizes[node.id as Graph.Node.Rid] = {
                width:  node.measured.width,
                height: node.measured.height,
            }
        }

        return sizes
    }

    public override cleanup(): void {
        this.actions.exploration.cleanup()
        this.setState({
            document:     null,
            expandedFrom: null,
        })

        this.history.getState().clear()
    }
}

/**
 * What's saved, and what's a step to undo: the nodes, the legend, how edges are drawn and the branch. Not the edges
 * themselves: they're read again after nodes change, and undoing brings back the edges they had. Nor the selection.
 */
export function hasSameContent(past: Step, current: Step): boolean {
    return past.document?.nodes === current.document?.nodes
        && past.document?.legend === current.document?.legend
        && past.document?.edgeType === current.document?.edgeType
        && past.document?.branch === current.document?.branch
}

export const LineageExplorerSDK = SDK.get<LineageExplorerSDKImpl>('LineageExplorer')

export namespace LineageExplorerSDK {

    export type State = {
        /** The open exploration's page: opened by its route, and saved as it's edited. It stays after the page is left. */
        document: LineageExplorer.Document | null

        /** Where the last expanded node was: the nodes it brought in slide out from there. Not undone. */
        expandedFrom: Graph.Node['position'] | null
    }

    export type Selectors = LineageExplorer.Document.Selectors
    export type Reducers  = LineageExplorer.Document.Reducers
    export type Actions   = LineageExplorerActions
    export type Dialogs   = _LineageExplorerSDKDialogs
}
