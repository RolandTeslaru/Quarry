import type { ComponentProps, ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'

// The point of a row's chevron fits the notch of the next. The first has no notch, the last no point.
const ROW = `-mb-[7px] flex items-start bg-secondary p-1 pt-2.5 pb-[13px] [--notch:9px] [--point:9px]
    first:pt-1 first:[--notch:0px] last:mb-0 last:pb-1 last:[--point:0px]
    [clip-path:polygon(0_0,calc(50%_-_28px)_0,50%_var(--notch),calc(50%_+_28px)_0,100%_0,100%_calc(100%_-_var(--point)),calc(50%_+_28px)_calc(100%_-_var(--point)),50%_100%,calc(50%_-_28px)_calc(100%_-_var(--point)),0_calc(100%_-_var(--point)))]`

interface ListProps {
    children: ReactNode
}



export function FilterList({ children }: ListProps) {
    return <ol className='flex w-full flex-col empty:hidden'>{children}</ol>
}

interface RowProps {
    name:     string
    onRemove: () => void
    children: ReactNode
}



export function FilterRow({ name, onRemove, children }: RowProps) {
    return (
        <li className={ROW}>
            {children}
            <Button
                variant='minimal'
                size='icon-xs'
                icon='cross'
                className='mt-0.5'
                aria-label={`Remove ${name} filter`}
                onClick={onRemove}
            />
        </li>
    )
}

export function FilterRowSkeleton() {
    return (
        <li className={ROW}>
            <div className='flex h-7 items-center gap-2 px-1'>
                <Skeleton className='size-4 bg-muted-foreground/20' />
                <Skeleton className='h-3 w-36 bg-muted-foreground/20' />
            </div>
        </li>
    )
}

interface ButtonProps extends ComponentProps<typeof Button> {
    name:      string
    condition: string
    icons?:    ReactNode
}



export function FilterButton({ name, condition, icons, ...props }: ButtonProps) {
    return (
        <Button
            {...props}
            variant='minimal'
            aria-label={`Edit ${name} filter`}
            className='h-auto min-w-0 flex-1 items-start justify-start gap-2 p-1
                text-left text-[13px] leading-5 font-normal whitespace-normal'
        >
            <Icon name='filter-keep' className='mt-0.5 text-muted-foreground' />
            <span className='wrap-anywhere'>
                {name}{' '}
                <span className='font-medium underline decoration-dotted underline-offset-4'>{condition}</span>
            </span>
            {icons && <span className='ml-auto flex h-5 shrink-0 items-center gap-1'>{icons}</span>}
        </Button>
    )
}
