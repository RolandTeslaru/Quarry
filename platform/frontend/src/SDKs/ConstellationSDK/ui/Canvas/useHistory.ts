import { shallow } from 'zustand/shallow'
import { useStoreWithEqualityFn } from 'zustand/traditional'
import { ConstellationSDK } from '../../sdk'



export function useHistory() {
    return useStoreWithEqualityFn(ConstellationSDK.history, history => ({
        canUndo: history.pastStates.length > 0,
        canRedo: history.futureStates.length > 0,
    }), shallow)
}
