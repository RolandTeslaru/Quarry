import type { ReactNode } from 'react'
import { Card } from '@quarry/standard-ui/foundations/card'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'

// Rows the skeleton draws: as many as a card usually lists.
const SKELETON_ROWS = [0, 1, 2]

interface Props {
    title:      ReactNode
    /** What it lists, counted beside the title; none while it loads. */
    count?:     number
    className?: string
    children:   ReactNode
}

/** One of a type's sections: a titled card, its count beside the title. */
export function TypeCard({ title, count, className, children }: Props) {
    return (
        <Card.Root className={cn('gap-0 py-0', className)}>
            <h3 className='flex h-12 items-center gap-2 border-b px-4 type-label font-semibold'>
                {title}
                {count !== undefined && (
                    <span className='rounded-sm bg-secondary px-1.5 type-secondary text-foreground'>{count}</span>
                )}
            </h3>
            {children}
        </Card.Root>
    )
}

/** A card's body while it loads: a few rows. */
export function TypeCardSkeleton() {
    return (
        <div className='flex flex-col gap-3 p-4' role='status' aria-label='Loading'>
            {SKELETON_ROWS.map(row => <Skeleton key={row} className='h-4 w-2/3' />)}
        </div>
    )
}

/** What a property is to its object type: its title, its primary key. */
export function PropertyRoles({ isTitle, isPrimaryKey }: { isTitle: boolean; isPrimaryKey: boolean }) {
    return (
        <>
            {isTitle && <span className='rounded-sm bg-teal-500/15 px-1.5 type-secondary text-teal-700 dark:text-teal-300'>Title</span>}
            {isPrimaryKey && <span className='rounded-sm bg-violet-500/15 px-1.5 type-secondary text-violet-700 dark:text-violet-300'>Primary key</span>}
        </>
    )
}
