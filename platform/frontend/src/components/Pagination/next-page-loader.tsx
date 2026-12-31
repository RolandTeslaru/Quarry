import { useEffect, useRef, type ReactNode } from 'react'
import type { UseInfiniteQueryResult } from '@tanstack/react-query'

interface Props {
    request:  Pick<UseInfiniteQueryResult, 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'>
    skeleton: ReactNode
}

/** A paged list's end: scrolled into view, it loads the next page, with the skeleton in its place. */
export function NextPageLoader({ request, skeleton }: Props) {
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
        <div ref={ref} className='min-h-2 shrink-0'>
            {isFetchingNextPage && skeleton}
        </div>
    )
}
