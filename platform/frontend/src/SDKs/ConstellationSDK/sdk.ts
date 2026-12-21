import type { Constellation, Graph } from '@quarry/shared/domain'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { ConstellationActions } from './actions'
import { _createConstellationDialogs_, type _ConstellationSDKDialogs } from './dialogs'
import { _constellationSelectors_, type _ConstellationSDKSelectors } from './selectors'

@SDK('Constellation')
export class ConstellationSDKImpl extends BaseSDK<ConstellationSDK.State> {

    public readonly useStore: BaseSDK.Store<ConstellationSDK.State> = createWithEqualityFn(
        immer<ConstellationSDK.State>(() => ({
            documents: {},
        })),
        shallow,
    )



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
    }
}

export const ConstellationSDK = SDK.get<ConstellationSDKImpl>('Constellation')

export namespace ConstellationSDK {

    export interface Edge extends Graph.Edge {
        links: Constellation['links']
    }

    export type Expansion = Record<Graph.Node.Rid, {
        from: Graph.Node['position']
        hop:  number
    }>

    export interface Document extends Graph.Document<Constellation.Node, Edge> {
        constellation: Constellation.Meta
        selection:     Graph.Node.Rid[]
        searches:      Constellation['searches']
        expansion?:    Expansion
    }

    export type State = {
        documents: Record<Constellation.Rid, Document>
    }

    export type Actions   = ConstellationActions
    export type Dialogs   = _ConstellationSDKDialogs
    export type Selectors = _ConstellationSDKSelectors
}
