import type { ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'

interface Props {
    title:         string
    summary:       string[]
    flagClassName: string
    minimized:     boolean
    onToggle:      () => void
    onRemove?:     () => void
    children:      ReactNode
}



export function Node({ title, summary, flagClassName, minimized, onToggle, onRemove, children }: Props) {
    return (
        <section className='surface rounded-md border text-sm'>
            <div className={cn('flex items-center gap-2 py-1 pr-1 pl-2.5', !minimized && 'border-b')}>
                <Icon name='flag' filled className={cn('size-3 shrink-0', flagClassName)} />
                <h4 className='shrink-0 type-column-header'>{title}</h4>
                <span className='min-w-0 flex-1 truncate type-secondary'>
                    {minimized && summary.join(' · ')}
                </span>
                <Button
                    size='icon-xs'
                    variant='minimal'
                    icon={minimized ? 'chevron-down' : 'chevron-up'}
                    aria-label={minimized ? `Expand ${title}` : `Minimize ${title}`}
                    aria-expanded={!minimized}
                    onClick={onToggle}
                />
                {onRemove && (
                    <Button
                        size='icon-xs'
                        variant='minimal'
                        icon='cross'
                        aria-label={`Remove ${title}`}
                        onClick={onRemove}
                    />
                )}
            </div>

            {!minimized && <div className='flex flex-col'>{children}</div>}
        </section>
    )
}
