import { Library } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { cn } from '@quarry/standard-ui/utils/cn'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { RESOURCE_TYPE_LABELS } from '@/routes/shell.layout/components/apps'
import type { ViewSize } from '../root'
import { SIZE_STYLES } from './sizes'

/** An item's checkbox while choosing several: ticked, not ticked, or an item that can't be. */
export type Tick = 'on' | 'off' | 'none'

interface Props {
    resource: Library.Resource.Base
    size:     ViewSize
    disabled: boolean
    tick?:    Tick
    onOpen:   () => void
}

/**
 * One resource as a card: projects and folders as the yellow folder, anything
 * else as its owning app's glyph (bare — no tile). `data-library-*` mark it for a context menu.
 */
export function ItemCard({ resource, size, disabled, tick, onOpen }: Props) {
    return (
        <div className='relative min-w-0'>
            {(tick === 'on' || tick === 'off') && (
                <Checkbox
                    className='absolute top-2 left-2 z-10'
                    aria-label={`Select ${resource.name}`}
                    checked={tick === 'on'}
                    onCheckedChange={onOpen}
                />
            )}

            <button
                type='button'
                data-library-item={resource.type}
                data-library-rid={resource.rid}
                disabled={disabled}
                title={resource.description ?? resource.name}
                className={cn(
                    'group flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-md p-2 text-center select-none',
                    'hover:bg-muted disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent',
                )}
                onClick={onOpen}
            >
                <ResourceIcon type={resource.type} size={SIZE_STYLES[size].cardIcon} className='transition-transform group-enabled:group-hover:scale-105' />
                <span className='w-full truncate text-xs font-medium'>{resource.name}</span>
            </button>
        </div>
    )
}

/** One resource as a row of the list: its icon and name, its kind, when it last changed. Clicking the row opens it. */
export function ItemRow({ resource, size, disabled, tick, onOpen }: Props) {
    return (
        <ListView.Row
            data-library-item={resource.type}
            data-library-rid={resource.rid}
            disabled={disabled}
            title={resource.description ?? resource.name}
            onClick={onOpen}
        >
            <ListView.Cell>
                <span className='flex min-w-0 items-center gap-2'>
                    {tick && (
                        <Checkbox
                            className={cn(tick === 'none' && 'invisible')}
                            aria-label={`Select ${resource.name}`}
                            checked={tick === 'on'}
                            // The row's own click ticks it already.
                            onClick={event => event.stopPropagation()}
                            onCheckedChange={onOpen}
                        />
                    )}
                    <ResourceIcon type={resource.type} size={SIZE_STYLES[size].rowIcon} />
                    <span className='truncate'>{resource.name}</span>
                </span>
            </ListView.Cell>
            <ListView.Cell secondary>{RESOURCE_TYPE_LABELS[resource.type]}</ListView.Cell>
            <ListView.Cell secondary><DateTime value={resource.updatedAt} /></ListView.Cell>
        </ListView.Row>
    )
}
