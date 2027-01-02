import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'

// The label and the value of each row, uneven like real ones.
const ROWS = [
    ['w-10', 'w-20'],
    ['w-14', 'w-28'],
    ['w-16', 'w-24'],
    ['w-12', 'w-36'],
    ['w-18', 'w-20'],
    ['w-14', 'w-16'],
    ['w-20', 'w-32'],
    ['w-12', 'w-24'],
]

interface Props {
    headerClassName?: string
    hasHeader:        boolean
}



export function InspectorSkeleton({ headerClassName, hasHeader }: Props) {
    return (
        <div role='status' aria-label='Loading object' className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            {hasHeader && (
                <>
                    <div className={cn('flex items-center gap-3 border-b p-4', headerClassName)}>
                        <Skeleton className='size-10 shrink-0 bg-foreground/10' />
                        <Skeleton className='h-4 w-36 bg-foreground/10' />
                    </div>
                    <div className='flex flex-col gap-2.5 border-b p-4'>
                        <SkeletonRow label='w-16' value='w-24' />
                        <SkeletonRow label='w-16' value='w-40' />
                    </div>
                </>
            )}

            <div className='flex flex-col gap-2.5 p-4'>
                {ROWS.map(([label, value], index) => (
                    <SkeletonRow key={index} label={label} value={value} />
                ))}
            </div>
        </div>
    )
}



interface RowProps {
    label: string       // their widths
    value: string
}



function SkeletonRow({ label, value }: RowProps) {
    return (
        <div className='grid h-5 grid-cols-[6.5rem_1fr] items-center gap-x-3'>
            <Skeleton className={cn('h-3 bg-foreground/10', label)} />
            <Skeleton className={cn('h-3 bg-foreground/10', value)} />
        </div>
    )
}
