import { createContext, use } from 'react'
import type { BaseSDK } from './BaseSDK'

/**
 * The context of a local SDK, for the components inside to read the one they're in. They get the SDK beside its state:
 *
 *   export const ObjectFiltersContext = createLocalSDKContext<ObjectFiltersLocalSDK>('ObjectFilters')
 *
 *   <ObjectFiltersContext value={sdk}>…</ObjectFiltersContext>
 *
 *   const [filters, actions] = ObjectFiltersContext.useStore((s, sdk) => [s.filters, sdk.actions])
 *
 * It takes a name, not the class: an SDK and its components import each other, so the class may not exist yet.
 */
export function createLocalSDKContext<SDK extends BaseSDK<any>>(name: string) {

    const context = createContext<SDK | null>(null)

    function useLocalSDK(): SDK {

        const sdk = use(context)

        if (!sdk)
            throw new Error(`There's no ${name} local SDK around this component`)

        return sdk
    }

    function useStore<Selected>(selector: (state: SDK['state'], sdk: SDK) => Selected): Selected {

        const sdk = useLocalSDK()

        return sdk.useStore(state => selector(state, sdk))
    }

    function useWith<Selected, const Queries extends readonly BaseSDK.Query[]>(
        selector: (state: SDK['state'], sdk: SDK) => Selected,
        queries:  (query: SDK['query']) => Queries,
    ) {
        const sdk = useLocalSDK()

        return sdk.useWith(state => selector(state, sdk), queries)
    }

    return Object.assign(context, {
        useStore,
        useWith,
    })
}
