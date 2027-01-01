import { Ontology } from '@quarry/shared/domain'
import type { Operator } from './conditions'
import { selectors } from './selectors'
import { INITIAL_VIEW, type State, type Tab } from './state'

import OObject = Ontology.Object

// Every change to the state. Whatever changes what's listed also clears the inspected object, which may not be in it.
export const reducers = {

    // ── View ─────────────────────────────────────────────────────────────────────────────────────────────────────────

    // The Selected tab always opens unfiltered.
    setTab(s: State, tab: Tab): void {
        s.currentTab     = tab
        s.views.selected = { ...INITIAL_VIEW }

        reducers.clearInspected(s)
    },

    setText(s: State, text: string): void {
        if (selectors.canChoose(s))
            s.views[s.currentTab].text = text
        else
            s.condition.value = text

        reducers.clearInspected(s)
    },



    // ── Condition ────────────────────────────────────────────────────────────────────────────────────────────────────

    setOperator(s: State, operator: Operator): void {
        s.currentTab         = 'all'
        s.condition.operator = operator

        reducers.clearInspected(s)
    },

    updateCondition(s: State, changes: Partial<State['condition']>): void {
        Object.assign(s.condition, changes)
    },



    // ── Selection ────────────────────────────────────────────────────────────────────────────────────────────────────

    choose(s: State, items: OObject.Meta[], checked: boolean): void {
        if (!s.multiple)
            s.chosen.clear()

        for (const item of items) {
            if (checked)
                s.chosen.set(item.rid, item)
            else
                s.chosen.delete(item.rid)
        }
    },

    clearChosen(s: State): void {
        s.chosen.clear()
    },

    updateAllSelectionRequest(s: State, changes: Partial<State['pendingAllSelectionRequest']>): void {
        Object.assign(s.pendingAllSelectionRequest, changes)
    },



    // ── Details ──────────────────────────────────────────────────────────────────────────────────────────────────────

    // Clicking an object also picks it, when there's only one to pick.
    inspect(s: State, item: OObject.Meta): void {
        if (!s.multiple)
            reducers.choose(s, [item], true)

        s.inspected   = item
        s.detailsOpen = true
    },

    clearInspected(s: State): void {
        s.inspected = null
    },

    toggleDetails(s: State): void {
        s.detailsOpen = !s.detailsOpen
    },
}
