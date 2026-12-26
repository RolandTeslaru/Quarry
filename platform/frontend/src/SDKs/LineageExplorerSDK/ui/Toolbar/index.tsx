import { useStoreWithEqualityFn } from 'zustand/traditional'
import { shallow } from 'zustand/shallow'
import { App } from '@/AppKit'
import { EdgeTypeMenu } from '@/components/Graph/EdgeTypeMenu'
import { LayoutMenu } from '@/components/Graph/LayoutMenu'
import { LineageExplorerSDK } from '../../sdk'

/** The canvas's tools: adding, arranging, undo and redo, how edges are drawn, and the legend. */
export function LineageToolbar() {
    const [isEmpty, isLegendVisible, edgeType] = LineageExplorerSDK.useDocument(d => [
        d.selectors.node.getCount(d) === 0,
        d.legend.isVisible,
        d.edgeType,
    ])
    // Shallow, as the SDK's own store compares: a plain useStore would see a new array each time.
    const [canUndo, canRedo] = useStoreWithEqualityFn(LineageExplorerSDK.history, history => [
        history.pastStates.length > 0,
        history.futureStates.length > 0,
    ], shallow)

    return (
        <App.Float.Toolbar.Root aria-label='Canvas tools' className='pointer-events-auto'>
            <App.Float.Toolbar.Item icon='plus' label='Add' onClick={() => LineageExplorerSDK.dialogs.resource.openAdd()} />
            <LayoutMenu disabled={isEmpty} onSelect={layout => LineageExplorerSDK.actions.graph.arrange(layout)} />
            <App.Float.Toolbar.Group label='Undo/redo'>
                <App.Float.Toolbar.Button icon='undo' label='Undo' disabled={!canUndo} onClick={() => LineageExplorerSDK.actions.history.undo()} />
                <App.Float.Toolbar.Button icon='redo' label='Redo' disabled={!canRedo} onClick={() => LineageExplorerSDK.actions.history.redo()} />
            </App.Float.Toolbar.Group>
            <EdgeTypeMenu
                value={edgeType}
                disabled={isEmpty}
                onSelect={type => LineageExplorerSDK.actions.graph.setEdgeType(type)}
            />
            <App.Float.Toolbar.Item
                icon='eye-open'
                label='Legend'
                active={isLegendVisible}
                onClick={() => LineageExplorerSDK.actions.legend.toggle()}
            />
        </App.Float.Toolbar.Root>
    )
}
