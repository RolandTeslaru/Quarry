import type { Constellation, Graph } from '@quarry/shared/domain'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { temporal } from 'zundo'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { ConstellationActions } from './actions'
import { _createConstellationDialogs_, type _ConstellationSDKDialogs } from './dialogs'
import { _constellationSelectors_, type _ConstellationSDKSelectors } from './selectors'

// Snapshots share everything unchanged, so a long history stays cheap.
const HISTORY_LIMIT = 50

@SDK('Constellation')
export class ConstellationSDKImpl extends BaseSDK<ConstellationSDK.State> {

    private readonly store = createWithEqualityFn(
        temporal(
            immer<ConstellationSDK.State>(() => ({
                documents: {},
            })),
            {
                limit:    HISTORY_LIMIT,
                equality: hasSameCanvases,
            },
        ),
        shallow,
    )



    public readonly useStore: BaseSDK.Store<ConstellationSDK.State> = this.store



    // Read it with zustand's `useStoreWithEqualityFn(ConstellationSDK.history, …)`.
    public readonly history = this.store.temporal



    public readonly actions: ConstellationSDK.Actions = new ConstellationActions(this)



    public readonly selectors: ConstellationSDK.Selectors = _constellationSelectors_



    public readonly dialogs: ConstellationSDK.Dialogs = _createConstellationDialogs_()



    public override readonly query = {
        constellations: {
            queryKey:  ['constellation', 'constellations'] as const,
            queryFn:   () => this.actions.list(),
            staleTime: 0,
        },

        constellation: (rid: Constellation.Rid) => ({
            queryKey:  ['constellation', 'constellation', rid] as const,
            queryFn:   () => this.actions.get(rid),
            staleTime: 0,
        }),
    }



    public override cleanup(): void {
        this.actions.cleanup()
        this.setState({ documents: {} })
        this.history.getState().clear()
    }
}

// Only a change to the nodes, the links or how they're drawn is a step to undo. Selecting, saving and editing searches aren't.
function hasSameCanvases(past: ConstellationSDK.State, current: ConstellationSDK.State): boolean {
    return Object.values(current.documents).every(({ constellation, nodes, edges, edgeType }) => {
        const document = past.documents[constellation.rid]

        return document?.nodes === nodes && document.edges === edges && document.edgeType === edgeType
    })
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

    export interface Document extends Graph.Document<Constellation.Node, Edge> {
        constellation: Constellation.Meta
        selection:     Graph.Node.Rid[]
        searches:      Constellation['searches']
        edgeType:      Constellation['edgeType']
        expansion?:    Expansion
    }

    export type State = {
        documents: Record<Constellation.Rid, Document>
    }

    export type Actions   = ConstellationActions
    export type Dialogs   = _ConstellationSDKDialogs
    export type Selectors = _ConstellationSDKSelectors
}
