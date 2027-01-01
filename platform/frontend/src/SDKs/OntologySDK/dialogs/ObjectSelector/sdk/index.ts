import { enableMapSet } from 'immer'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '@/SDKs/core/BaseSDK'
import { scopeStore } from '@/SDKs/core/scopeStore'
import { ObjectFiltersLocalSDK } from '@/SDKs/OntologySDK/ui/ObjectFilters/sdk'
import { ObjectSelectorActions } from './actions'
import type { ObjectSelectorOptions } from './options'
import { queries } from './queries'
import { reducers } from './reducers'
import { selectors } from './selectors'
import { getInitialState, type State, type Tab } from './state'

enableMapSet()



/**
 * An SDK for one open object selector dialog: what it remembers, what it loads, and what can be done with it. Local, as
 * each dialog has its own, so its parts read it through `ObjectSelectorContext`.
 */
export class ObjectSelectorLocalSDK extends BaseSDK<State> {

    public readonly useStore: BaseSDK.Store<State>

    public readonly actions = new ObjectSelectorActions(this)

    public override readonly query = queries

    // Each tab's filters, which stay in this store.
    public readonly filters: Record<Tab, ObjectFiltersLocalSDK>



    public constructor(options: ObjectSelectorOptions, public readonly onClose: () => void) {
        super()

        this.useStore = createWithEqualityFn(
            immer<State>(() => getInitialState(options)),
            shallow,
        )

        this.filters = {
            all: new ObjectFiltersLocalSDK(scopeStore(this.useStore, {
                read:     selectors.allFilters,
                write:    state => state.views.all,
                onChange: reducers.clearInspected,
            })),
            selected: new ObjectFiltersLocalSDK(scopeStore(this.useStore, {
                read:     selectors.selectedFilters,
                write:    state => state.views.selected,
                onChange: reducers.clearInspected,
            })),
        }
    }



    // Closing the dialog stops a "Select all" that's still loading.
    public cleanup(): void {
        this.actions.selection.stop()
    }
}
