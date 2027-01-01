import type { KeyboardEvent, ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Command } from '@quarry/standard-ui/foundations/command'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import type { IconName } from '@quarry/standard-ui/icons'
import { number } from '@/utils/format'

interface ColumnProps {
    title:    string
    count:    number        // how many are ticked
    onClear:  () => void
    children: ReactNode
}



export function Column({ title, count, onClear, children }: ColumnProps) {
    return (
        <section aria-label={title} className='relative min-w-0'>
            {/* Over the list, whose rows scroll under it and fade out before its text. */}
            <div className='pointer-events-none absolute inset-x-0 top-0 z-10 flex h-9 items-center justify-between pr-2 pl-3'>
                <h4 className='type-column-header tabular-nums'>
                    {title} {count > 0 && `(${number(count)})`}
                </h4>
                {count > 0 && (
                    <Button size='xs' variant='minimal' className='pointer-events-auto'
                        onClick={onClear}
                        onKeyDown={keepKey}
                    >
                        Clear
                    </Button>
                )}
            </div>

            {/* Relative, so it also clips the rows' hidden text for screen readers. */}
            <div role='group' aria-label={title}
                className='relative h-69 scroll-pt-9 overflow-y-auto overscroll-contain pt-9
                    mask-t-from-[calc(100%-2.25rem)] mask-t-to-[calc(100%-1.625rem)]'
            >
                {children}
            </div>
        </section>
    )
}



interface ColumnEmptyProps {
    icon: IconName
    text: string
}



// In place of a column's options. Short enough to leave the column without a scrollbar.
export function ColumnEmpty({ icon, text }: ColumnEmptyProps) {
    return <NonIdealState icon={icon} iconSize={28} description={text} className='h-56 min-h-0 gap-3 p-4' />
}



interface OptionProps {
    value:    string
    checked:  boolean
    onToggle: () => void
    children: ReactNode
}



export function Option({ value, checked, onToggle, children }: OptionProps) {
    return (
        <Command.Item value={value} aria-checked={checked} onSelect={onToggle}>
            {/* Only shows the state: the whole row is what's clicked. */}
            <Checkbox aria-hidden tabIndex={-1} className='pointer-events-none' checked={checked} />
            {children}
        </Command.Item>
    )
}



// For a button inside the Command, which would otherwise take its Enter to tick the highlighted option.
export function keepKey(event: KeyboardEvent) {
    event.stopPropagation()
}
