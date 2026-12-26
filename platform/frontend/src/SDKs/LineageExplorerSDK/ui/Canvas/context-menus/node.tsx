import { useRouter } from '@tanstack/react-router'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { formatShortcut } from '@/components/Graph/shortcuts'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { OpenInSubMenu } from '@/SDKs/LibrarySDK/ui/LibraryExplorer/context-menus/open-in'
import { LineageExplorerSDK } from '../../../sdk'



// They act on the selection, which a right-click makes this node if it isn't part of it.
export function NodeMenuItems() {

    const router = useRouter()

    const [nodes, selection] = LineageExplorerSDK.useDocument(d => [d.nodes, d.selection])

    const { graph } = LineageExplorerSDK.actions

    // Removing it empties the selection while the menu is still closing.
    const [first] = selection.map(rid => nodes[rid].libraryResource)
    const single  = selection.length === 1

    return (
        <>
            <ContextMenu.Sub>
                <ContextMenu.SubTrigger disabled={!single} icon={<Icon name='graph' />}>
                    Expand
                </ContextMenu.SubTrigger>
                <ContextMenu.SubContent>
                    <ContextMenu.Item onSelect={() => void graph.expand(selection[0], ['upstream'])}>
                        <Icon name='arrow-left' />
                        What feeds it
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => void graph.expand(selection[0], ['downstream'])}>
                        <Icon name='arrow-right' />
                        What it feeds
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => void graph.expand(selection[0], ['upstream', 'downstream'])}>
                        <Icon name='arrows-horizontal' />
                        Both
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>E</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Sub>
                <ContextMenu.SubTrigger icon={<Icon name='selection' />}>
                    Select
                </ContextMenu.SubTrigger>
                <ContextMenu.SubContent>
                    <ContextMenu.Item onSelect={() => graph.selectLineage(['upstream'])}>
                        <Icon name='arrow-left' />
                        Everything upstream
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>U</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => graph.selectLineage(['downstream'])}>
                        <Icon name='arrow-right' />
                        Everything downstream
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>D</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => graph.selectLineage(['upstream', 'downstream'])}>
                        <Icon name='arrows-horizontal' />
                        Both
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>L</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                    <ContextMenu.Separator />
                    <ContextMenu.Item onSelect={() => graph.selectSameType()}>
                        <Icon name='multi-select' />
                        Same type
                    </ContextMenu.Item>
                    <ContextMenu.Item onSelect={() => graph.selectAll()}>
                        <Icon name='select' />
                        All
                        <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Mod+A')}</ContextMenu.Shortcut>
                    </ContextMenu.Item>
                </ContextMenu.SubContent>
            </ContextMenu.Sub>
            {single && (
                <OpenInSubMenu url={router.buildLocation(resourceRoute(first.type, first.rid)).href} />
            )}
            <ContextMenu.Separator />
            <ContextMenu.Item onSelect={() => graph.keepOnly(selection)}>
                <Icon name='filter-keep' />
                {single ? 'Keep only this' : 'Keep only these'}
            </ContextMenu.Item>
            <ContextMenu.Item onSelect={() => graph.remove(selection)}>
                <Icon name='trash' />
                Remove
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Delete')}</ContextMenu.Shortcut>
            </ContextMenu.Item>
        </>
    )
}
