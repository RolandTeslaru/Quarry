import { Library } from '@quarry/shared/domain'
import { Table } from '@quarry/standard-ui/foundations/table'
import { cn } from '@quarry/standard-ui/utils/cn'
import { DateTime } from '@/components/DateTime'
import { ResourceIcon } from '@/components/ResourceIcon'
import { RESOURCE_TYPE_LABELS } from '@/routes/shell.layout/components/apps'
import type { ViewSize } from '../root'
import { SIZE_STYLES } from './sizes'

interface Props {
    resource: Library.Resource.Base
    size:     ViewSize
    disabled: boolean
    onOpen:   () => void
}

/**
 * One resource as a card: projects and folders as the yellow folder, anything
 * else as its owning app's glyph (bare — no tile). `data-library-*` mark it for a context menu.
 */
export function ItemCard({ resource, size, disabled, onOpen }: Props) {
    return (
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
    )
}

/**
 * One resource as a row of the list: its icon and name, its kind, when it last changed. Clicking the row opens
 * it. Every other row is white on the content's grey, rounded at its ends, as Finder's stripes; the cells carry it, as a row can't round.
 */
export function ItemRow({ resource, size, disabled, onOpen }: Props) {
    const styles = SIZE_STYLES[size]

    return (
        <Table.Row
            data-library-item={resource.type}
            data-library-rid={resource.rid}
            aria-disabled={disabled}
            title={resource.description ?? resource.name}
            className={cn(
                'cursor-pointer border-0 select-none hover:bg-transparent',
                'odd:[&>td]:surface hover:[&>td]:bg-highlight',
                '[&>td:first-child]:rounded-l-md [&>td:last-child]:rounded-r-md',
                disabled && 'cursor-default opacity-50',
            )}
            onClick={disabled ? undefined : onOpen}
        >
            <Table.Cell className={cn('px-2 py-0', styles.listRow, styles.listText)}>
                <span className='flex min-w-0 items-center gap-2'>
                    <ResourceIcon type={resource.type} size={styles.rowIcon} />
                    <span className='truncate'>{resource.name}</span>
                </span>
            </Table.Cell>
            <Table.Cell className={cn('truncate px-2 py-0 text-muted-foreground', styles.listRow, styles.listText)}>{RESOURCE_TYPE_LABELS[resource.type]}</Table.Cell>
            <Table.Cell className={cn('truncate px-2 py-0 text-muted-foreground', styles.listRow, styles.listText)}><DateTime value={resource.updatedAt} /></Table.Cell>
        </Table.Row>
    )
}
