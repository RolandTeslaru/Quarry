import type { BaseSDK } from './BaseSDK'

interface Scope<State, Part> {
    read: (state: State) => Part

    // What Immer changes, when what's read is worked out from more than that.
    write?: (state: State) => Partial<Part>

    // What else changes with it, in the same `setState`.
    onChange?: (state: State) => void
}



/**
 * A part of a store, as a store of its own: for handing a child only what concerns it, without a second copy.
 *
 *   const filters = scopeStore(this.useStore, { read: s => s.views[s.currentTab] })
 */
export function scopeStore<State, Part>(
    store: BaseSDK.Store<State>,
    { read, write = read, onChange }: Scope<State, Part>,
): BaseSDK.Store<Part> {

    function useStore<Selected>(selector: (part: Part) => Selected): Selected {
        return store(state => selector(read(state)))
    }

    const scoped = {
        getState:        () => read(store.getState()),
        getInitialState: () => read(store.getInitialState()),

        setState: (change: (part: Partial<Part>) => void) => store.setState(draft => {
            const state = draft as State

            change(write(state))
            onChange?.(state)
        }),

        subscribe: (listener: (part: Part, previous: Part) => void) => store.subscribe((state, previous) => {
            listener(read(state), read(previous))
        }),
    }

    return Object.assign(useStore, scoped) as unknown as BaseSDK.Store<Part>
}
