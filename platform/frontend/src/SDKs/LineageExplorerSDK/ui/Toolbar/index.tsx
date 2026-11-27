import { useStoreWithEqualityFn } from 'zustand/traditional'
import { shallow } from 'zustand/shallow'
import { App } from '@/AppKit'
import { LineageExplorerSDK } from '../../sdk'

/** The canvas's tools, under the nav: adding, arranging, undo and redo, how edges are drawn, and the legend. */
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
        <App.Float.Toolbar.Root aria-label='Canvas tools'>
            <App.Float.Toolbar.Item icon='plus' label='Add' onClick={() => LineageExplorerSDK.dialogs.resource.openAdd()} />
            <App.Float.Toolbar.Item icon='layout-auto' label='Layout' disabled={isEmpty} onClick={() => LineageExplorerSDK.actions.graph.arrange()} />
            <App.Float.Toolbar.Group label='Undo/redo'>
                <App.Float.Toolbar.Button icon='undo' label='Undo' disabled={!canUndo} onClick={() => LineageExplorerSDK.actions.history.undo()} />
                <App.Float.Toolbar.Button icon='redo' label='Redo' disabled={!canRedo} onClick={() => LineageExplorerSDK.actions.history.redo()} />
            </App.Float.Toolbar.Group>
            <App.Float.Toolbar.Group label='Edges'>
                <App.Float.Toolbar.Button
                    icon='curved-range-chart'
                    label='Bezier edges'
                    active={edgeType === 'bezier'}
                    onClick={() => LineageExplorerSDK.actions.graph.setEdgeType('bezier')}
                />
                <App.Float.Toolbar.Button
                    icon='one-to-one'
                    label='Floating edges'
                    active={edgeType === 'floating'}
                    onClick={() => LineageExplorerSDK.actions.graph.setEdgeType('floating')}
                />
            </App.Float.Toolbar.Group>
            <App.Float.Toolbar.Item
                icon='eye-open'
                label='Legend'
                active={isLegendVisible}
                onClick={() => LineageExplorerSDK.actions.legend.toggle()}
            />
        </App.Float.Toolbar.Root>
    )
}
