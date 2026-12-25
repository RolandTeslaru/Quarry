import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'



// A new search's shape: a start, a relationship and an end.
export function WayfinderSkeleton() {
    return (
        <div role='status' aria-label='Loading the Wayfinder' className='flex min-h-0 flex-1 flex-col'>
            <div className='flex shrink-0 items-center gap-1 border-b p-2'>
                <Skeleton className='h-7 flex-1' />
                <Skeleton className='size-7' />
                <Skeleton className='h-7 w-20' />
                <Skeleton className='size-7' />
            </div>

            <div className='surface-content min-h-0 flex-1 p-3'>
                <NodeSkeleton />

                <div className='flex flex-col items-center'>
                    <span className='ml-0.5 h-4 border-l-2' />
                    <Skeleton className='h-7 w-38 rounded-full' />
                    <span className='ml-0.5 h-4 border-l-2' />
                </div>

                <NodeSkeleton isStep />

                <Skeleton className='mx-auto mt-4 h-7 w-23' />
            </div>

            <div className='shrink-0 border-t p-2'>
                <Skeleton className='h-7' />
            </div>
        </div>
    )
}



function NodeSkeleton({ isStep }: { isStep?: boolean }) {
    return (
        <div className='surface rounded-md border'>
            <div className='flex h-8 items-center gap-2 px-2.5'>
                <Skeleton className='size-3' />
                <Skeleton className='h-3 w-10' />
            </div>
            <div className='flex h-8.25 items-center gap-2 border-t px-2.5'>
                <Skeleton className='h-3 w-24' />
            </div>
            {isStep && (
                <div className='flex h-8.25 items-center justify-between border-t px-2.5'>
                    <Skeleton className='h-3 w-20' />
                    <Skeleton className='h-3 w-24' />
                </div>
            )}
        </div>
    )
}
