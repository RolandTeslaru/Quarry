import type { ReactNode } from 'react'
import { Library } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import { LibrarySDK } from '../../../sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { RESOURCE_TYPE_LABELS } from '@/routes/shell.layout/components/apps'
import { matchesQuery, useLibraryExplorer, type ShowAs, type ViewSize } from '../root'
import { LibraryContextMenu } from '../context-menus'
import { ItemCard, ItemRow, type Tick } from './items'
import { SIZE_STYLES } from './sizes'

// Sections in this order; anything else the server lists comes after.
const TYPE_ORDER: Library.Resource.Type[] = ['project', 'folder', 'dataset', 'mediaset', 'source', 'workspace', 'lineage-exploration']

const SKELETON_ITEMS = [0, 1, 2, 3, 4, 5, 6, 7]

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
        query => [query.project.list],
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
        query => [query.resource.listChildren(rid)],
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
    const { setCwd, onItemClick, isItemDisabled, ticked, searchQuery, showAs } = useLibraryExplorer()

    function open(resource: Library.Resource.Base) {
        if (Library.Resource.CONTAINERS.includes(resource.type)) {
            setCwd(resource.rid)

            return
        }

        onItemClick?.(resource)
    }

    // Projects and folders open on a click, so they aren't ticked.
    function getTick(resource: Library.Resource.Base): Tick | undefined {
        if (!ticked)
            return undefined

        if (Library.Resource.CONTAINERS.includes(resource.type) || isItemDisabled?.(resource))
            return 'none'

        return ticked.has(resource.rid) ? 'on' : 'off'
    }

    if (pending && resources.length === 0)
        return (
            <ContentSkeleton
                size={size}
                className={className}
                showAs={showAs}
                checkbox={ticked !== undefined}
            />
        )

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

    // One list, in the sections' order.
    if (showAs === 'list') {
        return (
            <LibraryContextMenu>
                <ResourceList size={size} className={className}>
                    {groups.flatMap(([, group]) => group).map(resource => (
                        <ItemRow
                            key={resource.rid}
                            resource={resource}
                            size={size}
                            disabled={isItemDisabled?.(resource) ?? false}
                            tick={getTick(resource)}
                            onOpen={() => open(resource)}
                        />
                    ))}
                </ResourceList>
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
                                    tick={getTick(resource)}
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



interface ResourceListProps {
    size:       ViewSize
    className?: string
    children:   ReactNode
}



function ResourceList({ size, className, children }: ResourceListProps) {
    const styles = SIZE_STYLES[size]

    return (
        <div className={className}>
            <ListView.Root size={size}>
                <ListView.Header>
                    <ListView.Column>Name</ListView.Column>
                    <ListView.Column className={styles.kindColumn}>Kind</ListView.Column>
                    <ListView.Column className={styles.dateColumn}>Date modified</ListView.Column>
                </ListView.Header>
                <ListView.Body>{children}</ListView.Body>
            </ListView.Root>
        </div>
    )
}



interface SkeletonProps extends Props {
    showAs?:   ShowAs
    checkbox?: boolean
}



export function ContentSkeleton({ size = 'default', className, showAs, checkbox }: SkeletonProps) {
    const styles = SIZE_STYLES[size]

    if (showAs === 'list') {
        const iconSize = size === 'sm' ? 'size-4' : 'size-5'

        return (
            <ResourceList size={size} className={className}>
                {SKELETON_ITEMS.map(item => (
                    <ListView.Row key={item}>
                        <ListView.Cell>
                            <div className='flex items-center gap-2'>
                                {checkbox && <Skeleton className='size-4 rounded-sm bg-foreground/10' />}
                                <Skeleton className={cn('bg-foreground/10', iconSize)} />
                                <Skeleton className='h-3 w-2/5 bg-foreground/10' />
                            </div>
                        </ListView.Cell>
                        <ListView.Cell>
                            <Skeleton className='h-3 w-1/2 bg-foreground/10' />
                        </ListView.Cell>
                        <ListView.Cell>
                            <Skeleton className='h-3 w-2/3 bg-foreground/10' />
                        </ListView.Cell>
                    </ListView.Row>
                ))}
            </ResourceList>
        )
    }

    return (
        <div className={cn('flex flex-col gap-2', className)}>
            <Skeleton className='h-3 w-20' />

            <div className={cn('grid', styles.grid)}>
                {SKELETON_ITEMS.map(card => (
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
