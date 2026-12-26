import { createContext, useContext, type ComponentProps } from 'react'
import { Collapsible as CollapsiblePrimitive } from '@quarry/standard-ui/foundations/collapsible'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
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

interface ListViewContextValue {
    size:   ListViewSize
    // On a card the stripe is a translucent dark (--list-stripe), as the card is already the page stripe's colour; a
    // list inside a striped row darkens again.
    onCard: boolean
}

const ListViewContext = createContext<ListViewContextValue>({ size: 'default', onCard: false })

// In a Group, the group carries the stripe and the rounding, not each row.
const GroupContext = createContext(false)

interface RootProps extends ComponentProps<'table'> {
    size?: ListViewSize
    /** On a card (`surface`), as a home's sections, or inside another list's row: its stripes darken what's under them. */
    onCard?: boolean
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
 *
 * A row that opens something under it (a run's steps) is a Collapsible, in place of the Body: the row and what it opens
 * are one stripe and one rounded block, it slides open and shut, and the stripes below don't shift.
 *
 *   <ListView.Collapsible.Root key={…}>
 *       <ListView.Collapsible.Trigger>
 *           <ListView.Cell>…</ListView.Cell>
 *       </ListView.Collapsible.Trigger>
 *       <ListView.Collapsible.Content colSpan={…}>…</ListView.Collapsible.Content>
 *   </ListView.Collapsible.Root>
 */
function Root({ size = 'default', onCard = false, className, ...props }: RootProps) {
    return (
        <ListViewContext value={{ size, onCard }}>
            <Table.Root className={cn('table-fixed', className)} {...props} />
        </ListViewContext>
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
    const { size }      = useContext(ListViewContext)
    const { row, head } = SIZES[size]

    return (
        <th
            className={cn(
                'relative px-2 text-left text-muted-foreground',
                '[&:not(:first-child)]:before:absolute [&:not(:first-child)]:before:inset-y-1.5 [&:not(:first-child)]:before:left-0',
                '[&:not(:first-child)]:before:w-px [&:not(:first-child)]:before:bg-border',
                row,
                head,
                className,
            )}
            {...props}
        />
    )
}

function Body(props: ComponentProps<'tbody'>) {
    return <Table.Body {...props} />
}

// Its own tbody: groups alternate as rows do, counted among the tbodies (the header's thead left out).
function Group({ className, ...props }: ComponentProps<'tbody'>) {
    const { onCard } = useContext(ListViewContext)

    return (
        <GroupContext value={true}>
            <tbody
                className={cn(
                    onCard ? '[&:nth-of-type(even)>tr>td]:bg-list-stripe' : '[&:nth-of-type(odd)>tr>td]:surface',
                    '[&>tr:first-child>td:first-child]:rounded-tl-md [&>tr:first-child>td:last-child]:rounded-tr-md',
                    '[&>tr:last-child>td:first-child]:rounded-bl-md [&>tr:last-child>td:last-child]:rounded-br-md',
                    // A shut row (a closed collapsible's: its content hidden) leaves the one above it as the block's end.
                    '[&>tr:has(+tr>td>[hidden])>td:first-child]:rounded-bl-md [&>tr:has(+tr>td>[hidden])>td:last-child]:rounded-br-md',
                    className,
                )}
                {...props}
            />
        </GroupContext>
    )
}

interface RowProps extends ComponentProps<'tr'> {
    disabled?: boolean
    striped?:  boolean
}

// The cells carry the stripe and the hover, as a row can't round its ends.
function Row({ disabled = false, striped = true, onClick, className, ...props }: RowProps) {
    const { onCard } = useContext(ListViewContext)
    const inGroup    = useContext(GroupContext)

    return (
        <Table.Row
            aria-disabled={disabled || undefined}
            className={cn(
                'border-0 select-none hover:bg-transparent',
                // On a card the darker stripe goes on even rows, so the first row is the lighter one, as on the page.
                striped && !inGroup && (onCard ? 'even:[&>td]:bg-list-stripe' : 'odd:[&>td]:surface'),
                !inGroup && '[&>td:first-child]:rounded-l-md [&>td:last-child]:rounded-r-md',
                // Important: a stripe's colour can come later in the stylesheet than the hover, and would win.
                onClick && !disabled && 'cursor-pointer hover:[&>td]:bg-highlight!',
                disabled && 'opacity-50',
                className,
            )}
            onClick={disabled ? undefined : onClick}
            {...props}
        />
    )
}

type CollapsibleRootProps = ComponentProps<typeof CollapsiblePrimitive.Root>

// A Group, opening and shutting.
function CollapsibleRoot({ children, ...props }: CollapsibleRootProps) {
    return (
        <CollapsiblePrimitive.Root asChild {...props}>
            <Group>{children}</Group>
        </CollapsiblePrimitive.Root>
    )
}

// The row that opens it: clicking it opens or shuts what's under it.
function CollapsibleTrigger(props: RowProps) {
    return (
        <CollapsiblePrimitive.Trigger asChild>
            <Row {...props} />
        </CollapsiblePrimitive.Trigger>
    )
}

interface CollapsibleContentProps {
    /** The list's column count: what it opens spans them all. */
    colSpan:    number
    className?: string
    children:   React.ReactNode
}

// A row can't animate its height: its cell holds what slides.
function CollapsibleContent({ colSpan, className, children }: CollapsibleContentProps) {
    return (
        <tr>
            <td colSpan={colSpan} className='p-0'>
                <CollapsiblePrimitive.Content className={className}>{children}</CollapsiblePrimitive.Content>
            </td>
        </tr>
    )
}

interface CellProps extends ComponentProps<'td'> {
    /** Grey, as what describes the row: its kind, size, date. */
    secondary?: boolean
}

function Cell({ secondary = false, className, ...props }: CellProps) {
    const { size }      = useContext(ListViewContext)
    const { row, text } = SIZES[size]

    return (
        <Table.Cell
            className={cn('truncate px-2 py-0', row, text, secondary && 'text-muted-foreground', className)}
            {...props}
        />
    )
}



const SKELETON_WIDTHS = ['w-2/5', 'w-3/5', 'w-1/3', 'w-1/2', 'w-1/4']

interface SkeletonProps extends Pick<RootProps, 'size' | 'onCard' | 'aria-label'> {
    count:          number
    rowClassName?:  string
    iconClassName?: string
    striped?:       boolean
    checkbox?:      boolean
    secondary?:     boolean
}



function ListSkeleton({ count, rowClassName, iconClassName, checkbox, secondary, striped, ...props }: SkeletonProps) {
    return (
        <Root {...props} aria-busy>
            <Body>
                {Array.from({ length: count }, (_, index) => (
                    <Row key={index} striped={striped}>
                        <Cell>
                            <div className={cn('flex items-center gap-2', rowClassName)}>
                                {checkbox && <Skeleton className='size-4 rounded-sm bg-foreground/10' />}
                                {iconClassName && <Skeleton className={cn('bg-foreground/10', iconClassName)} />}
                                <div className='flex flex-1 flex-col gap-1.5'>
                                    <Skeleton
                                        className={cn(
                                            'h-3 bg-foreground/10',
                                            SKELETON_WIDTHS[index % SKELETON_WIDTHS.length],
                                        )}
                                    />
                                    {secondary && <Skeleton className='h-2.5 w-2/3 bg-foreground/10' />}
                                </div>
                            </div>
                        </Cell>
                    </Row>
                ))}
            </Body>
        </Root>
    )
}



export const ListView = {
    Root,
    Skeleton: ListSkeleton,
    Header,
    Column,
    Body,
    Group,
    Row,
    Cell,
    Collapsible: {
        Root:    CollapsibleRoot,
        Trigger: CollapsibleTrigger,
        Content: CollapsibleContent,
    },
}
