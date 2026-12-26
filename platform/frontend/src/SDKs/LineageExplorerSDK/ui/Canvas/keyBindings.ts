import { getShortcut } from '@/components/Graph/shortcuts'
import { LineageExplorerSDK } from '../../sdk'



export function handleKeyDown(event: KeyboardEvent): void {

    const { actions, dialogs, document } = LineageExplorerSDK
    const { nodes, selection }           = document

    const hasNodes = Object.keys(nodes).length > 0

    switch (getShortcut(event)) {
        case 'A':
            dialogs.resource.openAdd()
            break

        case 'Mod+A':
            actions.graph.selectAll()
            break

        case 'F':
            if (hasNodes)
                actions.view.fit({ animate: true })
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
            if (selection.length === 1)
                void actions.graph.expand(selection[0], ['upstream', 'downstream'])
            break

        case 'U':
            if (selection.length)
                actions.graph.selectLineage(['upstream'])
            break

        case 'D':
            if (selection.length)
                actions.graph.selectLineage(['downstream'])
            break

        case 'L':
            if (selection.length)
                actions.graph.selectLineage(['upstream', 'downstream'])
            break

        default:
            return
    }

    event.preventDefault()
}
