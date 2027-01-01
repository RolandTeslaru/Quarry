import { Ontology } from '@quarry/shared/domain'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { formatShortcut } from '@/components/Graph/shortcuts'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../../../sdk'
import { getCanvasRid } from '../../../selectors'
import { Relationships } from './relationships'



// They act on the selection, which a right-click makes this node if it isn't part of it.
export function NodeMenuItems() {

    const [{ nodes, selection }, traversing, steps] = ConstellationSDK.useStore(({ document, traversing, wayfinder }) => [
        document!,
        traversing,
        wayfinder.search.steps.length,
    ] as const)

    const { actions } = ConstellationSDK

    const selected = selection.map(id => nodes[id])
    const grouped  = selected.filter(node => node.groupRid)

    const canvasNodes = new Set(selected.map(getCanvasRid))
    const types       = new Set(selected.map(node => Ontology.Object.getTypeRid(node.objectRid)))

    // A start, step or end is objects of one type.
    const placeable = types.size === 1 && !traversing

    return (
        <>
            <ContextMenu.Sub>
                <ContextMenu.SubTrigger icon={<Icon name='graph' />}>
                    Explore around
                </ContextMenu.SubTrigger>
                <ContextMenu.SubContent
                    className='max-h-(--radix-context-menu-content-available-height) max-w-80 overflow-y-auto'
                >
                    <ContextMenu.Item disabled={traversing} onSelect={() => void actions.explore.follow('all')}>
                        <Icon name='graph' />
                        All linked objects
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>E</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    {selected.length === 2 && (
                        <ContextMenu.Item disabled={traversing} onSelect={() => void actions.explore.follow('shortest')}>
                            <Icon name='path' />
                            Shortest path
                            <ContextMenu.Shortcut className='pl-3 tracking-normal'>P</ContextMenu.Shortcut>
                        </ContextMenu.Item>
                    )}
                    {selected.length > 1 && (
                        <ContextMenu.Item disabled={traversing} onSelect={() => void actions.explore.follow('shared')}>
                            <Icon name='people' />
                            Shared neighbors
                        </ContextMenu.Item>
                    )}
                    <ContextMenu.Item disabled={traversing} onSelect={() => void actions.explore.follow('canvas')}>
                        <Icon name='link' />
                        Links to objects on canvas
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Mod+Alt+S')}</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    <ContextMenu.Separator />
                    <Relationships />
                </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Sub>
                <ContextMenu.SubTrigger icon={<Icon name='path-search' />}>
                    Wayfinder
                </ContextMenu.SubTrigger>
                <ContextMenu.SubContent>
                    <ContextMenu.Item disabled={!placeable} onSelect={() => void actions.wayfinder.startHere()}>
                        <Icon name='flag' className='text-emerald-500!' />
                        Start from here
                    </ContextMenu.Item>
                    <ContextMenu.Item
                        disabled={!placeable || steps >= Ontology.Wayfinder.MAX_DEPTH}
                        onSelect={() => void actions.wayfinder.addStepHere()}
                    >
                        <Icon name='plus' />
                        Add as step
                    </ContextMenu.Item>
                    <ContextMenu.Item disabled={!placeable} onSelect={() => void actions.wayfinder.endHere()}>
                        <Icon name='flag' className='text-primary!' />
                        End here
                    </ContextMenu.Item>
                </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Separator />
            <ContextMenu.Sub>
                <ContextMenu.SubTrigger icon={<Icon name='selection' />}>
                    Select
                </ContextMenu.SubTrigger>
                <ContextMenu.SubContent>
                    <ContextMenu.Item onSelect={() => actions.document.selectLinked({ keepSelection: false })}>
                        <Icon name='link' />
                        Linked objects
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>L</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => actions.document.selectLinked({ keepSelection: true })}>
                        <Icon name='selection-box-add' />
                        Add linked objects
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Shift+L')}</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => actions.document.selectSameType()}>
                        <Icon name='cube' />
                        Objects of the same type
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => actions.document.selectAll()}>
                        <Icon name='select' />
                        All objects
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Mod+A')}</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Item onSelect={() => actions.setDetails('selection')}>
                <Icon name='properties' />
                Show
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>I</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Separator />
            {canvasNodes.size > 1 && (
                <ContextMenu.Item disabled={types.size > 1} onSelect={() => actions.document.group(selection)}>
                    <Icon name='group-objects' />
                    Group
                </ContextMenu.Item>
            )}
            {grouped.length > 0 && (
                <ContextMenu.Item onSelect={() => actions.document.ungroup(grouped.map(node => node.rid))}>
                    <Icon name='ungroup-objects' />
                    Ungroup
                    <Badge variant='secondary' className='ml-auto bg-foreground/10 tabular-nums'>{number(grouped.length)}</Badge>
                </ContextMenu.Item>
            )}
            <ContextMenu.Item onSelect={() => actions.document.remove(selection)}>
                <Icon name='trash' />
                Remove
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Delete')}</ContextMenu.Shortcut>
            </ContextMenu.Item>
        </>
    )
}
