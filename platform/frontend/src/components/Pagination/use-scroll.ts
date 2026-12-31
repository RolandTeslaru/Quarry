import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query'
import type { BaseSDK } from '@/SDKs/core/BaseSDK'

interface Page {
    items:      unknown[]
    nextOffset: number | null
}

interface Pages<T extends Page> {
    items: T['items'][number][]     // of every page
    pages: T[]
}



type PageQuery<T extends Page> = BaseSDK.Query<T> & {
    refetchInterval?: (query: { state: { data?: T | InfiniteData<T> } }) => number | false
}



// Every page loaded so far of a list: `getPage` gives the query for the page at an offset.
export function useScroll<T extends Page>(
    getPage:  (offset: number) => PageQuery<T>,
    options?: Pick<BaseSDK.Query, 'enabled' | 'staleTime'>,
) {

    const { queryKey, enabled, staleTime, refetchInterval } = getPage(0)

    return useInfiniteQuery({
        // A single page and an infinite list have different shapes in the cache.
        queryKey:         [...queryKey, 'scroll'] as const,
        queryFn:          ({ pageParam }) => getPage(pageParam).queryFn(),
        initialPageParam: 0,
        getNextPageParam: (page: T) => page.nextOffset,
        enabled,
        staleTime,
        refetchInterval,
        select:           joinPages<T>,
        ...options,
    })
}



function joinPages<T extends Page>({ pages }: InfiniteData<T>): Pages<T> {
    return {
        items: pages.flatMap(page => page.items),
        pages,
    }
}
