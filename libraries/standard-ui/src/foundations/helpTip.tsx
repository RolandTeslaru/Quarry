import type { ReactNode } from 'react'
import { Icon } from '../icons'
import { cn } from '../utils/cn'
import { Tooltip } from './Tooltip'

interface HelpTipProps {
    /** What the thing beside it is, in a sentence or two. */
    children:   ReactNode
    /** What it explains, for screen readers: "About primary keys". */
    label?:     string
    className?: string
}

/**
 * A "?" beside a label or a heading that explains it on hover or focus: what a primary key is, what a mapping does.
 * For what a newcomer can't guess from the word alone; a hint everyone needs goes under the label instead.
 */
export function HelpTip({ children, label = 'More about this', className }: HelpTipProps) {
    return (
        <Tooltip.Root>
            <Tooltip.Trigger asChild>
                <button
                    type='button'
                    aria-label={label}
                    className={cn(
                        'inline-grid size-4 shrink-0 cursor-help place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:text-foreground',
                        className,
                    )}
                >
                    <Icon name='help' className='size-3 text-current' />
                </button>
            </Tooltip.Trigger>
            <Tooltip.Content className='max-w-72 text-xs leading-snug'>{children}</Tooltip.Content>
        </Tooltip.Root>
    )
}
