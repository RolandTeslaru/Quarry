import { getShortcut } from '@/components/Graph/shortcuts'
import { ConstellationSDK } from '../../sdk'



export function handleKeyDown(event: KeyboardEvent): void {

    const { actions, dialogs, state } = ConstellationSDK
    const { nodes, selection }        = state.constellation!

    const hasNodes  = Object.keys(nodes).length > 0
    const canFollow = selection.length > 0 && !state.view.traversing

    switch (getShortcut(event)) {
        case 'A':
            dialogs.object.openSelector()
            break

        case 'Mod+A':
            actions.graph.selectAll()
            break

        case 'F':
            if (hasNodes)
                actions.view.fit()
            break

        case 'Shift+F':
            if (hasNodes)
                actions.graph.arrange('left-to-right')
            break

        case 'Mod+Z':
            actions.history.undo()
            break

        case 'Mod+Shift+Z':
        case 'Mod+Y':
            actions.history.redo()
            break

        case 'E':
        case 'Mod+Shift+S':
            if (canFollow)
                void actions.wayfinder.follow('all')
            break

        case 'Mod+Alt+S':
            if (canFollow)
                void actions.wayfinder.follow('canvas')
            break

        case 'P':
            if (canFollow && selection.length === 2)
                void actions.wayfinder.follow('shortest')
            break

        case 'I':
            if (selection.length)
                actions.view.setDetails('selection')
            break

        case 'L':
            if (selection.length)
                actions.graph.selectLinked({ keepSelection: false })
            break

        case 'Shift+L':
            if (selection.length)
                actions.graph.selectLinked({ keepSelection: true })
            break

        default:
            return
    }

    event.preventDefault()
}
