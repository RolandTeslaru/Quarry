import { createContext, useContext, type ComponentProps } from 'react'
import { Table } from '@quarry/standard-ui/foundations/table'
import { cn } from '@quarry/standard-ui/utils/cn'

/** `sm` for tight spots like pickers: 12px text, 24px rows. */
export type ListViewSize = 'default' | 'sm'

const SIZES: Record<ListViewSize, { head: string, text: string, row: string }> = {
    // The header is the values' size in grey, as Finder's: not the smaller column-header role.
    default: { head: 'type-body', text: '', row: 'h-8' },
    // Cells take no role of their own, so a size class is safe on them.
    sm:      { head: 'type-secondary', text: 'text-xs', row: 'h-6' },
}

const SizeContext = createContext<ListViewSize>('default')

interface RootProps extends ComponentProps<'table'> {
    size?: ListViewSize
}

/**
 * Finder's list view: striped rows (every other one white, rounded at its ends), no rules, no box, a header with
 * short dividers between its columns. Columns other than the first take a width; the first takes what's left.
 *
 *   <ListView.Root>
 *       <ListView.Header>
 *           <ListView.Column>Name</ListView.Column>
 *           <ListView.Column className='w-32'>Size</ListView.Column>
 *       </ListView.Header>
 *       <ListView.Body>
 *           <ListView.Row onClick={…}>
 *               <ListView.Cell>…</ListView.Cell>
 *               <ListView.Cell secondary>…</ListView.Cell>
 *           </ListView.Row>
 *       </ListView.Body>
 *   </ListView.Root>
 */
function Root({ size = 'default', className, ...props }: RootProps) {
    return (
        <SizeContext.Provider value={size}>
            <Table.Root className={cn('table-fixed', className)} {...props} />
        </SizeContext.Provider>
    )
}

function Header({ children }: { children: React.ReactNode }) {
    return (
        <Table.Header className='[&_tr]:border-0'>
            <Table.Row className='hover:bg-transparent'>{children}</Table.Row>
        </Table.Header>
    )
}

// A plain cell, not Table.Head, whose column-header role is smaller than the values. Every column after the
// first draws a short line at its left: a divider, not a full-height rule.
function Column({ className, ...props }: ComponentProps<'th'>) {
    const size = SIZES[useContext(SizeContext)]

    return (
        <th
            className={cn(
                'relative px-2 text-left text-muted-foreground',
                '[&:not(:first-child)]:before:absolute [&:not(:first-child)]:before:inset-y-1.5 [&:not(:first-child)]:before:left-0',
                '[&:not(:first-child)]:before:w-px [&:not(:first-child)]:before:bg-border',
                size.row,
                size.head,
                className,
            )}
            {...props}
        />
    )
}

function Body(props: ComponentProps<'tbody'>) {
    return <Table.Body {...props} />
}

interface RowProps extends ComponentProps<'tr'> {
    disabled?: boolean
}

// The cells carry the stripe and the hover, as a row can't round its ends.
function Row({ disabled = false, onClick, className, ...props }: RowProps) {
    return (
        <Table.Row
            aria-disabled={disabled || undefined}
            className={cn(
                'border-0 select-none hover:bg-transparent',
                'odd:[&>td]:surface [&>td:first-child]:rounded-l-md [&>td:last-child]:rounded-r-md',
                onClick && !disabled && 'cursor-pointer hover:[&>td]:bg-highlight',
                disabled && 'opacity-50',
                className,
            )}
            onClick={disabled ? undefined : onClick}
            {...props}
        />
    )
}

interface CellProps extends ComponentProps<'td'> {
    /** Grey, as what describes the row: its kind, size, date. */
    secondary?: boolean
}

function Cell({ secondary = false, className, ...props }: CellProps) {
    const size = SIZES[useContext(SizeContext)]

    return (
        <Table.Cell
            className={cn('truncate px-2 py-0', size.row, size.text, secondary && 'text-muted-foreground', className)}
            {...props}
        />
    )
}

export const ListView = {
    Root,
    Header,
    Column,
    Body,
    Row,
    Cell,
}
