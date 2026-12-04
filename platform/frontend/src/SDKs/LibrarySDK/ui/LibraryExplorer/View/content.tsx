import { Library } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Table } from '@quarry/standard-ui/foundations/table'
import { cn } from '@quarry/standard-ui/utils/cn'
import { LibrarySDK } from '../../../sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { RESOURCE_TYPE_LABELS } from '@/routes/shell.layout/components/apps'
import { matchesQuery, useLibraryExplorer, type ViewSize } from '../root'
import { LibraryContextMenu } from '../context-menus'
import { ItemCard, ItemRow } from './items'
import { SIZE_STYLES } from './sizes'

// Sections in this order; anything else the server lists comes after.
const TYPE_ORDER: Library.Resource.Type[] = ['project', 'folder', 'dataset', 'source', 'workspace', 'lineage-exploration']

const SKELETON_CARDS = [0, 1, 2, 3, 4, 5, 6, 7]

// Plain cells, not Table.Head: Finder's header is the values' size in grey, not the smaller column-header role.
const LIST_HEAD = 'relative px-2 text-left text-muted-foreground'

// A short line between two column headers, not a full-height rule.
const LIST_DIVIDER = 'before:absolute before:inset-y-1.5 before:left-0 before:w-px before:bg-border'

interface Props {
    /** Overrides the size chosen with the size dropdown: a picker's `sm`. */
    size?:      ViewSize
    className?: string
}

/** The open folder's contents — or the workspace's projects — as cards grouped by type, or as a list. */
export function Content({ size, className }: Props) {
    const { cwd, viewSize } = useLibraryExplorer()

    if (cwd === null)
        return <ProjectsContent size={size ?? viewSize} className={className} />

    return <FolderContent rid={cwd} size={size ?? viewSize} className={className} />
}

function ProjectsContent({ size, className }: Props) {
    const [projects, [projectsRequest]] = LibrarySDK.useWith(
        LibrarySDK.selectors.projects,
        query => [query.projects],
    )

    return (
        <Items
            resources={projects}
            pending={projectsRequest.isPending}
            error={projectsRequest.error}
            onRetry={() => void projectsRequest.refetch()}
            emptyText='No projects yet.'
            size={size}
            className={className}
        />
    )
}

interface FolderContentProps extends Props {
    rid: Library.Resource.Rid
}

function FolderContent({ rid, size, className }: FolderContentProps) {
    const [children, [childrenRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.children(state, rid),
        query => [query.children(rid)],
    )

    return (
        <Items
            resources={children}
            pending={childrenRequest.isPending}
            error={childrenRequest.error}
            onRetry={() => void childrenRequest.refetch()}
            emptyText='This folder is empty.'
            size={size}
            className={className}
        />
    )
}

interface ItemsProps extends Props {
    resources: Library.Resource.Base[]
    pending:   boolean
    error:     Error | null
    onRetry:   () => void
    emptyText: string
}

function Items({ resources, pending, error, onRetry, emptyText, size = 'default', className }: ItemsProps) {
    const { setCwd, onItemClick, isItemDisabled, searchQuery, showAs } = useLibraryExplorer()

    function open(resource: Library.Resource.Base) {
        if (Library.Resource.CONTAINERS.includes(resource.type)) {
            setCwd(resource.rid)

            return
        }

        onItemClick?.(resource)
    }

    if (pending && resources.length === 0)
        return <ContentSkeleton size={size} className={className} />

    if (error) {
        return (
            <div className={className}>
                <ErrorNotice error={error} />
                <Button onClick={onRetry}>Try again</Button>
            </div>
        )
    }

    const matching = resources.filter(resource => matchesQuery(resource, searchQuery))

    if (resources.length === 0)
        return <p className={cn('text-sm text-muted-foreground', className)}>{emptyText}</p>

    if (matching.length === 0)
        return <p className={cn('text-sm text-muted-foreground', className)}>Nothing matches “{searchQuery}”.</p>

    const groups = groupByType(matching)
    const styles = SIZE_STYLES[size]

    // One table, in the sections' order, as Finder's list: striped rows, no rules, no box.
    if (showAs === 'list') {
        return (
            <LibraryContextMenu>
                <div className={className}>
                    <Table.Root className='table-fixed'>
                        <Table.Header className='[&_tr]:border-0'>
                            <Table.Row className='hover:bg-transparent'>
                                <th className={cn(LIST_HEAD, styles.listRow, styles.listHead)}>Name</th>
                                <th className={cn(LIST_HEAD, styles.listRow, styles.listHead, LIST_DIVIDER, styles.kindColumn)}>Kind</th>
                                <th className={cn(LIST_HEAD, styles.listRow, styles.listHead, LIST_DIVIDER, styles.dateColumn)}>Date modified</th>
                            </Table.Row>
                        </Table.Header>
                        <Table.Body>
                            {groups.flatMap(([, group]) => group).map(resource => (
                                <ItemRow
                                    key={resource.rid}
                                    resource={resource}
                                    size={size}
                                    disabled={isItemDisabled?.(resource) ?? false}
                                    onOpen={() => open(resource)}
                                />
                            ))}
                        </Table.Body>
                    </Table.Root>
                </div>
            </LibraryContextMenu>
        )
    }

    return (
        <LibraryContextMenu>
            <div className={cn('flex flex-col gap-5', className)}>
                {groups.map(([type, group]) => (
                    <section key={type} className='flex flex-col gap-2'>
                        <h2 className='type-column-header'>
                            {group.length} {RESOURCE_TYPE_LABELS[type]}{group.length === 1 ? '' : 's'}
                        </h2>

                        <div className={cn('grid', styles.grid)}>
                            {group.map(resource => (
                                <ItemCard
                                    key={resource.rid}
                                    resource={resource}
                                    size={size}
                                    disabled={isItemDisabled?.(resource) ?? false}
                                    onOpen={() => open(resource)}
                                />
                            ))}
                        </div>
                    </section>
                ))}
            </div>
        </LibraryContextMenu>
    )
}

/** Placeholder cards while a folder loads. Exported as `LibraryExplorer.View.Skeleton`. */
export function ContentSkeleton({ size = 'default', className }: Props) {
    const styles = SIZE_STYLES[size]

    return (
        <div className={cn('flex flex-col gap-2', className)}>
            <Skeleton className='h-3 w-20' />

            <div className={cn('grid', styles.grid)}>
                {SKELETON_CARDS.map(card => (
                    <div key={card} className='flex flex-col items-center gap-1.5 p-2'>
                        <Skeleton className={cn('rounded-lg', styles.cardSkeleton)} />
                        <Skeleton className='h-3.5 w-20' />
                        <Skeleton className='h-3 w-12' />
                    </div>
                ))}
            </div>
        </div>
    )
}

function groupByType(resources: Library.Resource.Base[]): [Library.Resource.Type, Library.Resource.Base[]][] {
    const groups = new Map<Library.Resource.Type, Library.Resource.Base[]>()

    for (const resource of resources)
        groups.set(resource.type, [...(groups.get(resource.type) ?? []), resource])

    return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b))
}

function rank(type: Library.Resource.Type): number {
    const index = TYPE_ORDER.indexOf(type)

    return index === -1 ? TYPE_ORDER.length : index
}
