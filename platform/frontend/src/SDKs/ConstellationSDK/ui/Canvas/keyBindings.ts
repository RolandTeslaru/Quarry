import { Foundations } from '@quarry/shared/domain'
import { ConstellationSDK } from '../../sdk'

const IS_MAC = /Mac|iPad|iPhone/.test(navigator.platform)

// In the order macOS writes them.
const MAC_MODIFIERS = {
    Alt:   '⌥',
    Shift: '⇧',
    Mod:   '⌘',
}

// Where keys already mean something else.
const IGNORED = 'input, textarea, select, [contenteditable], [role=dialog], [role=menu], [role=listbox], [role=combobox]'



export function handleKeyDown(event: KeyboardEvent): void {

    if (event.defaultPrevented || event.repeat)
        return

    if (event.target instanceof Element && event.target.closest(IGNORED))
        return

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



// A shortcut as its platform writes it: 'Mod+Alt+S' is ⌥⌘S on a Mac, Ctrl+Alt+S elsewhere.
export function formatShortcut(shortcut: string): string {

    if (!IS_MAC)
        return shortcut.replace('Mod', 'Ctrl')

    const keys = shortcut.split('+')
    const key  = keys.at(-1)

    const modifiers = Foundations.getKeys(MAC_MODIFIERS)
        .filter(modifier => keys.includes(modifier))
        .map(modifier => MAC_MODIFIERS[modifier])

    return modifiers.join('') + (key === 'Delete' ? '⌫' : key)
}



function getShortcut(event: KeyboardEvent) {

    const keys: string[] = []

    if (event.metaKey || event.ctrlKey)
        keys.push('Mod')

    if (event.altKey)
        keys.push('Alt')

    if (event.shiftKey)
        keys.push('Shift')

    keys.push(event.code.replace(/^Key/, ''))

    return keys.join('+')
}
