import { useEffect, useRef } from 'react'
import type { UseInfiniteQueryResult } from '@tanstack/react-query'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'

interface Props {
    request: Pick<UseInfiniteQueryResult, 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'>
}

/** A paged list's end: scrolled into view, it loads the next page, if there is one, and spins while it does. */
export function NextPage({ request }: Props) {
    const ref = useRef<HTMLDivElement>(null)

    const { hasNextPage, isFetchingNextPage, fetchNextPage } = request

    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting && hasNextPage && !isFetchingNextPage)
                void fetchNextPage()
        })

        if (ref.current)
            observer.observe(ref.current)

        return () => observer.disconnect()
    }, [hasNextPage, isFetchingNextPage, fetchNextPage])

    return (
        <div ref={ref} className='flex min-h-2 shrink-0 justify-center py-1'>
            {isFetchingNextPage && <Spinner className='size-4' role='status' aria-label='Loading more' />}
        </div>
    )
}
