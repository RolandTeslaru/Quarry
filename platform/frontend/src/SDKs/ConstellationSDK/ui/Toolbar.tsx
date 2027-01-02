import { useStoreWithEqualityFn } from 'zustand/traditional'
import { shallow } from 'zustand/shallow'
import { Ontology } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LayoutMenu } from '@/components/Graph/LayoutMenu'
import { ConstellationSDK } from '../sdk'
import { getCanvasRid } from '../selectors'
import { AppearanceMenu } from './AppearanceMenu'



// The canvas's tools, in the navbar.
export function ConstellationToolbar() {

    const { actions, dialogs } = ConstellationSDK

    const { nodes, selection } = ConstellationSDK.useStore(s => s.document!)

    // Shallow, as the SDK's own store compares: a plain useStore would see a new array each time.
    const [canUndo, canRedo] = useStoreWithEqualityFn(ConstellationSDK.history, history => [
        history.pastStates.length > 0,
        history.futureStates.length > 0,
    ], shallow)

    const isEmpty = !Object.keys(nodes).length

    const selected = new Set(selection.map(id => getCanvasRid(nodes[id])))
    const types    = new Set(selection.map(id => Ontology.Object.getTypeRid(nodes[id].objectRid)))

    return (
        <App.Float.Toolbar.Root inline aria-label='Canvas tools'>
            <App.Float.Toolbar.Item icon='plus' label='Add objects' onClick={() => dialogs.object.openSelector()} />
            <App.Float.Toolbar.Separator />
            <LayoutMenu disabled={isEmpty} onSelect={layout => actions.document.arrange(layout)} />
            <AppearanceMenu disabled={isEmpty} />
            <App.Float.Toolbar.Item
                icon='group-objects'
                label='Group'
                disabled={selected.size < 2 || types.size > 1}
                onClick={() => actions.document.group(selection)}
            />
            <App.Float.Toolbar.Separator />
            <App.Float.Toolbar.Group label='Undo/redo'>
                <App.Float.Toolbar.Button icon='undo' label='Undo' disabled={!canUndo} onClick={() => actions.history.undo()} />
                <App.Float.Toolbar.Button icon='redo' label='Redo' disabled={!canRedo} onClick={() => actions.history.redo()} />
            </App.Float.Toolbar.Group>
        </App.Float.Toolbar.Root>
    )
}
