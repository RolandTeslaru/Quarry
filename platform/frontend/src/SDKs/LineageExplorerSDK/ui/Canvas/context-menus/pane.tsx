import { useStore } from 'zustand'
import { Foundations } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { LAYOUTS } from '@/components/Graph/layouts'
import { formatShortcut } from '@/components/Graph/shortcuts'
import { LineageExplorerSDK } from '../../../sdk'



export function PaneMenuItems() {

    const isEmpty = LineageExplorerSDK.useDocument(d => !Object.keys(d.nodes).length)

    const canUndo = useStore(LineageExplorerSDK.history, history => history.pastStates.length > 0)
    const canRedo = useStore(LineageExplorerSDK.history, history => history.futureStates.length > 0)

    const { actions, dialogs } = LineageExplorerSDK

    return (
        <>
            <ContextMenu.Item onSelect={() => dialogs.resource.openAdd()}>
                <Icon name='plus' />
                Add resources…
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>A</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item disabled={isEmpty} onSelect={() => actions.graph.selectAll()}>
                <Icon name='select' />
                Select all
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Mod+A')}</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Item disabled={isEmpty} onSelect={() => actions.view.fit({ animate: true })}>
                <Icon name='zoom-to-fit' />
                Fit graph
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>F</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Sub>
                <ContextMenu.SubTrigger disabled={isEmpty} icon={<Icon name='layout-auto' />}>
                    Layout
                </ContextMenu.SubTrigger>
                <ContextMenu.SubContent>
                    {Foundations.getKeys(LAYOUTS).map(layout => (
                        <ContextMenu.Item key={layout} onSelect={() => actions.graph.arrange(layout)}>
                            <Icon name={LAYOUTS[layout].icon} />
                            {LAYOUTS[layout].label}
                            {layout === 'left-to-right' && (
                                <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Shift+F')}</ContextMenu.Shortcut>
                            )}
                        </ContextMenu.Item>
                    ))}
                </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Separator />
            <ContextMenu.Item disabled={!canUndo} onSelect={() => actions.history.undo()}>
                <Icon name='undo' />
                Undo
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Mod+Z')}</ContextMenu.Shortcut>
            </ContextMenu.Item>
            <ContextMenu.Item disabled={!canRedo} onSelect={() => actions.history.redo()}>
                <Icon name='redo' />
                Redo
                <ContextMenu.Shortcut className='pl-3 tracking-normal'>{formatShortcut('Mod+Shift+Z')}</ContextMenu.Shortcut>
            </ContextMenu.Item>
        </>
    )
}
