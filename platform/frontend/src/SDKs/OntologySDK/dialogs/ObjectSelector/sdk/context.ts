import { createContext, use } from 'react'
import type { BaseSDK } from '@/SDKs/core/BaseSDK'
import type { ObjectSelectorLocalSDK } from '.'
import type { State } from './state'

const context = createContext<ObjectSelectorLocalSDK | null>(null)

/**
 * The local SDK of the dialog a part is in, read as any SDK is:
 *
 *   const [currentTab, actions] = ObjectSelectorContext.useStore(s => [s.currentTab, s.actions])
 *
 *   const [[chosen], [results]] = ObjectSelectorContext.useWith(s => [s.chosen], query => [query.object.quickSearch(request)])
 */
export const ObjectSelectorContext = Object.assign(context, {
    useStore,
    useWith,
})



function useStore<Selected>(selector: (state: State) => Selected): Selected {
    return useLocalSDK().useStore(selector)
}



function useWith<Selected, const Queries extends readonly BaseSDK.Query[]>(
    selector: (state: State) => Selected,
    queries:  (query: ObjectSelectorLocalSDK['query']) => Queries,
) {
    return useLocalSDK().useWith(selector, queries)
}



function useLocalSDK(): ObjectSelectorLocalSDK {

    const sdk = use(context)

    if (!sdk)
        throw new Error('The object selector’s parts must be rendered inside ObjectSelectorProvider')

    return sdk
}
