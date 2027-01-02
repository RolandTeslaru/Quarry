import { useStoreWithEqualityFn } from 'zustand/traditional'
import { shallow } from 'zustand/shallow'
import { App } from '@/AppKit'
import { LayoutMenu } from '@/components/Graph/LayoutMenu'
import { LineageExplorerSDK } from '../../sdk'
import { AppearanceMenu } from './AppearanceMenu'



// The canvas's tools, in the navbar.
export function LineageToolbar() {

    const { actions, dialogs } = LineageExplorerSDK

    const isEmpty = LineageExplorerSDK.useDocument(d => d.selectors.node.getCount(d) === 0)

    // Shallow, as the SDK's own store compares: a plain useStore would see a new array each time.
    const [canUndo, canRedo] = useStoreWithEqualityFn(LineageExplorerSDK.history, history => [
        history.pastStates.length > 0,
        history.futureStates.length > 0,
    ], shallow)

    return (
        <App.Float.Toolbar.Root inline aria-label='Canvas tools'>
            <App.Float.Toolbar.Item icon='plus' label='Add' onClick={() => dialogs.resource.openAdd()} />
            <App.Float.Toolbar.Separator />
            <LayoutMenu disabled={isEmpty} onSelect={layout => actions.graph.arrange(layout)} />
            <AppearanceMenu disabled={isEmpty} />
            <App.Float.Toolbar.Separator />
            <App.Float.Toolbar.Group label='Undo/redo'>
                <App.Float.Toolbar.Button icon='undo' label='Undo' disabled={!canUndo} onClick={() => actions.history.undo()} />
                <App.Float.Toolbar.Button icon='redo' label='Redo' disabled={!canRedo} onClick={() => actions.history.redo()} />
            </App.Float.Toolbar.Group>
        </App.Float.Toolbar.Root>
    )
}
