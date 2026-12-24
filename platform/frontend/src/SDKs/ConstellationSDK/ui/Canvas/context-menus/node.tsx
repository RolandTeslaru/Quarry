import { Ontology } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../../../sdk'
import { getCanvasRid } from '../../../selectors'
import { Relationships } from './relationships'

const MOD = /Mac|iPad|iPhone/.test(navigator.platform) ? '⌘' : 'Ctrl'



// They act on the selection, which a right-click makes this node if it isn't part of it.
export function NodeMenuItems() {

    const [{ nodes, selection }, traversing] = ConstellationSDK.useStore(({ constellation, view }) => [
        constellation!,
        view.traversing,
    ] as const)

    const { graph, view, wayfinder } = ConstellationSDK.actions

    const selected = selection.map(id => nodes[id])
    const grouped  = selected.filter(node => node.groupRid)

    const canvasNodes = new Set(selected.map(getCanvasRid))
    const types       = new Set(selected.map(node => Ontology.Object.getTypeRid(node.objectRid)))

    return (
        <>
            <ContextMenu.Sub>
                <ContextMenu.SubTrigger icon={<Icon name='graph' />}>
                    Explore around
                </ContextMenu.SubTrigger>
                <ContextMenu.SubContent
                    className='max-h-(--radix-context-menu-content-available-height) w-80 overflow-y-auto'
                >
                    <ContextMenu.Item disabled={traversing} onSelect={() => void wayfinder.follow('all')}>
                        <Icon name='graph' />
                        All linked objects
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>E</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    {selected.length === 2 && (
                        <ContextMenu.Item disabled={traversing} onSelect={() => void wayfinder.follow('shortest')}>
                            <Icon name='path' />
                            Shortest path
                            <ContextMenu.Shortcut className='pl-3 tracking-normal'>P</ContextMenu.Shortcut>
                        </ContextMenu.Item>
                    )}
                    {selected.length > 1 && (
                        <ContextMenu.Item disabled={traversing} onSelect={() => void wayfinder.follow('shared')}>
                            <Icon name='people' />
                            Shared neighbors
                        </ContextMenu.Item>
                    )}
                    <ContextMenu.Item disabled={traversing} onSelect={() => void wayfinder.follow('canvas')}>
                        <Icon name='link' />
                        Links to objects on canvas
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>{MOD}+Alt+S</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    <ContextMenu.Separator />
                    <Relationships />
                </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Item disabled={types.size > 1} onSelect={() => void wayfinder.openFromSelection()}>
                <Icon name='path-search' />
                Search from here…
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item onSelect={() => view.setDetails('selection')}>
                <Icon name='properties' />
                Show properties
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>I</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Item onSelect={() => graph.selectLinked({ keepSelection: false })}>
                <Icon name='selection' />
                Select linked objects
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>L</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Item onSelect={() => graph.selectLinked({ keepSelection: true })}>
                <Icon name='selection-box-add' />
                Include linked objects
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>Shift+L</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Separator />
            {canvasNodes.size > 1 && (
                <ContextMenu.Item disabled={types.size > 1} onSelect={() => graph.group(selection)}>
                    <Icon name='group-objects' />
                    Group
                </ContextMenu.Item>
            )}
            {grouped.length > 0 && (
                <ContextMenu.Item onSelect={() => graph.ungroup(grouped.map(node => node.rid))}>
                    <Icon name='ungroup-objects' />
                    Ungroup
                    <span className='type-secondary ml-auto pl-2 tabular-nums'>{number(grouped.length)}</span>
                </ContextMenu.Item>
            )}
            <ContextMenu.Item onSelect={() => graph.remove(selection)}>
                <Icon name='trash' />
                Remove from canvas
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>Delete</ContextMenu.Shortcut>
            </ContextMenu.Item>
        </>
    )
}
