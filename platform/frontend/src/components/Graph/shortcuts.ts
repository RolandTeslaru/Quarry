import { Foundations } from '@quarry/shared/domain'

const IS_MAC = /Mac|iPad|iPhone/.test(navigator.platform)

// In the order macOS writes them.
const MAC_MODIFIERS = {
    Alt:   '⌥',
    Shift: '⇧',
    Mod:   '⌘',
}

// Where keys already mean something else.
const IGNORED = 'input, textarea, select, [contenteditable], [role=dialog], [role=menu], [role=listbox], [role=combobox]'



// What was pressed, as 'Mod+Shift+Z'. Nothing when it wasn't meant for the canvas.
export function getShortcut(event: KeyboardEvent): string | undefined {

    if (event.defaultPrevented || event.repeat)
        return

    if (event.target instanceof Element && event.target.closest(IGNORED))
        return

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
