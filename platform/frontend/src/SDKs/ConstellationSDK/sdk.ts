import { createRef } from 'react'
import type { ReactFlowInstance } from '@xyflow/react'
import type { Constellation, Graph, Ontology } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { enableMapSet } from 'immer'
import { temporal } from 'zundo'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { ConstellationActions } from './actions'
import { _createConstellationDialogs_, type _ConstellationSDKDialogs } from './dialogs'
import { _constellationSelectors_, type _ConstellationSDKSelectors } from './selectors'
import { getInitialState } from './state'
import type { NodeDriver } from './ui/Canvas/ObjectNode'
import type { EdgeDriver } from './ui/Canvas/RelationshipEdge'

enableMapSet()

// Snapshots share everything unchanged, so a long history stays cheap.
const HISTORY_LIMIT = 50

type Step = Pick<ConstellationSDK.State, 'document'>



@SDK('Constellation')
export class ConstellationSDKImpl extends BaseSDK<ConstellationSDK.State> {

    private readonly store = createWithEqualityFn(
        temporal(
            immer<ConstellationSDK.State>(() => getInitialState()),
            {
                limit:      HISTORY_LIMIT,
                partialize: ({ document }) => ({ document }),
                equality:   hasSameCanvases,
            },
        ),
        shallow,
    )



    public readonly useStore: BaseSDK.Store<ConstellationSDK.State> = this.store



    // Read it with zustand's `useStore(ConstellationSDK.history, …)`.
    public readonly history = this.store.temporal



    // Mutable, not reactive.
    public readonly runtime = {
        canvas:    createRef<HTMLDivElement>(),
        // The part of the canvas that nothing covers, which the graph is fitted into.
        viewport:  createRef<HTMLDivElement>(),
        reactFlow: null as ReactFlowInstance<NodeDriver, EdgeDriver> | null,
    }



    public readonly actions: ConstellationSDK.Actions = new ConstellationActions(this)



    public readonly selectors: ConstellationSDK.Selectors = _constellationSelectors_



    public readonly dialogs: ConstellationSDK.Dialogs = _createConstellationDialogs_()



    public override readonly query = {
        /** Every list of constellations: the key prefix to invalidate after a write. */
        constellations: {
            queryKey: ['constellation', 'constellations'] as const,
        },

        /** A page of the constellations the user can see. The last page stays until the next one is in. */
        list: (request: Constellation.API.List.Request) => ({
            queryKey:        ['constellation', 'constellations', 'page', request] as const,
            queryFn:         () => this.actions.list(request),
            staleTime:       0,
            placeholderData: keepPreviousData,
        }),

        get: (rid: Constellation.Rid) => ({
            queryKey:  ['constellation', 'constellation', rid] as const,
            queryFn:   () => this.actions.get(rid),
            staleTime: 0,
        }),
    }



    public override cleanup(): void {
        this.actions.cleanup()
        this.setState(getInitialState())
        this.history.getState().clear()
    }
}

// Only a change to the nodes, the links or how they're drawn is a step to undo. Selecting, saving and editing searches aren't.
function hasSameCanvases(past: Step, current: Step): boolean {
    return past.document?.nodes === current.document?.nodes
        && past.document?.edges === current.document?.edges
        && past.document?.appearance === current.document?.appearance
}



export const ConstellationSDK = SDK.get<ConstellationSDKImpl>('Constellation')

export namespace ConstellationSDK {

    export interface Edge extends Graph.Edge {
        links: Constellation['links']
    }

    // What the canvas draws: one object, or a group's.
    export interface CanvasNode extends Graph.Node {
        members: Constellation.Node[]
    }

    export type Expansion = Record<Graph.Node.Rid, {
        from: Graph.Node['position']
        hop:  number
    }>

    export interface OpenConstellation extends Graph.Document<Constellation.Node, Edge> {
        meta:       Constellation.Meta
        selection:  Graph.Node.Rid[]
        searches:   Constellation['searches']
        appearance: Constellation['appearance']
        expansion?: Expansion
    }

    // The search open in the sidebar, and its run.
    export interface Wayfinder {
        id:           number                        // a new one starts its panels over
        search:       Ontology.Wayfinder.Search     // as it's edited
        minimized:    Set<number>                   // the cards, by position
        startMissing: boolean                       // staged without anything to start from
        run:          Wayfinder.Run | null          // null until it's staged
    }

    export namespace Wayfinder {

        // The paths a search comes down to, run one by one. Each is known by its place among them.
        export interface Run {
            plan:         ReturnType<typeof Ontology.Wayfinder.planPaths>
            included:     Set<number>
            results:      Record<number, Run.Result>
            running:      boolean
            pauseOnMatch: boolean
        }

        export namespace Run {

            // What a path found, or why it couldn't be followed.
            export interface Result extends Ontology.Wayfinder.Traversal {
                error?: string
            }
        }
    }

    export type State = {
        // Its page renders, and its actions run, only once the route has opened one. It stays after the page is left.
        document: OpenConstellation | null

        // The rest starts over each time one is opened, and isn't undone.

        // The Wayfinder's.
        rightSidebarOpen: boolean
        // What the drawer shows: a relationship, or the selected objects.
        details:          Graph.Edge.Id | 'selection' | null
        // How many times the graph was laid out: it's fitted again after each.
        arrangements:     number
        // Whether links are being followed from the selection.
        traversing:       boolean
        wayfinder:        Wayfinder
    }

    export type Actions   = ConstellationActions
    export type Dialogs   = _ConstellationSDKDialogs
    export type Selectors = _ConstellationSDKSelectors
}
