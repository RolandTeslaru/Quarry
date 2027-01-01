import { getInitialWayfinderState } from './reducers/wayfinder'
import type { ConstellationSDK } from './sdk'



// Opening a constellation starts everything else over.
export function getInitialState(document: ConstellationSDK.State['document'] = null): ConstellationSDK.State {
    return {
        document,
        rightSidebarOpen: true,
        details:          null,
        arrangements:     0,
        traversing:       false,
        wayfinder:        getInitialWayfinderState(),
    }
}
