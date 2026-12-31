import type { ReactNode } from 'react'
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ErrorNotice } from '../ErrorNotice'
import { NextPageLoader } from './next-page-loader'

interface Props<Page> {
    request:   UseInfiniteQueryResult<InfiniteData<Page>>
    skeleton?: ReactNode
    children:  (data: InfiniteData<Page>) => ReactNode
}



// A list that loads its next page when scrolled to the end.
export function QueryResult<Page>({
    request,
    skeleton = <Skeleton className='mx-2 h-40' />,
    children,
}: Props<Page>) {

    const { data, error, isEnabled, isPending, isError, isFetchNextPageError } = request

    // A request that's turned off is pending too, but nothing is on its way.
    if (isPending && !isEnabled)
        return null

    if (isPending)
        return skeleton

    function retry() {
        if (isFetchNextPageError)
            void request.fetchNextPage()
        else
            void request.refetch()
    }

    // The pages already loaded stay when a refresh or the next page fails.
    return (
        <>
            {data && children(data)}

            {isError && (
                <div className='px-2'>
                    <ErrorNotice error={error} />
                    <Button type='button' size='sm' onClick={retry}>Retry</Button>
                </div>
            )}

            {isEnabled && !isError && <NextPageLoader request={request} skeleton={skeleton} />}
        </>
    )
}
