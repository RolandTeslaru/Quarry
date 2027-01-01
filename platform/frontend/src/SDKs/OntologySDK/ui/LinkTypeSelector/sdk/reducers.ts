import { Ontology } from '@quarry/shared/domain'
import { getSharedFilters, withBackingFilters } from '../backing'
import { selectors } from './selectors'
import type { State, Tab } from './state'

import Filter     = Ontology.Query.Filter
import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType

export const reducers = {

    // ── View ─────────────────────────────────────────────────────────────────────────────────────────────────────────

    // Each tab starts with an empty search.
    setTab(s: State, tab: Tab): void {
        s.currentTab = tab

        reducers.clearSearchText(s)
        reducers.clearHighlighted(s)
    },

    setSearchText(s: State, text: string): void {
        s.searchText = text

        reducers.clearHighlighted(s)
    },

    // The highlight stays, so you can tick one target after another with the keyboard.
    clearSearchText(s: State): void {
        s.searchText = ''
    },

    setDirection(s: State, direction: LinkType.Direction): void {
        s.direction = direction

        reducers.clearHighlighted(s)
    },

    setHighlighted(s: State, option: string): void {
        s.highlighted = option
    },

    // The list then highlights its first option, so Enter ticks it.
    clearHighlighted(s: State): void {
        s.highlighted = ''
    },



    // ── Targets ──────────────────────────────────────────────────────────────────────────────────────────────────────

    // The links on offer depend on the targets, so changing a target clears them. What found the target would hide most
    // of its links, so the search is cleared too.
    setTargets(s: State, rids: ObjectType.Rid[]): void {
        s.targetRids = rids

        reducers.clearLinks(s)
        reducers.clearSearchText(s)
    },

    clearTargets(s: State): void {
        reducers.setTargets(s, [])
    },

    toggleTarget(s: State, rid: ObjectType.Rid): void {
        if (s.targetRids.includes(rid))
            reducers.setTargets(s, s.targetRids.filter(target => target !== rid))
        else
            reducers.setTargets(s, [...s.targetRids, rid])
    },



    // ── Links ────────────────────────────────────────────────────────────────────────────────────────────────────────

    toggleLink(s: State, linkType: LinkType): void {

        const { rid, backing } = linkType

        if (s.links[rid]) {
            delete s.links[rid]
            return
        }

        const link: Filter.LinkedTo.Link = {
            linkTypeRid: rid,
            direction:   selectors.getDirection(s, linkType),
        }

        s.links[rid] = link

        // It gets the filters of the others stored in the same object type.
        if (backing.kind === 'object')
            s.links[rid] = withBackingFilters(link, backing.objectTypeRid, getSharedFilters(s.links, backing.objectTypeRid))
    },

    clearLinks(s: State): void {
        s.links = {}
    },

    // On the object type that stores these links.
    setBackingFilters(
        s:             State,
        linkTypeRids:  LinkType.Rid[],
        objectTypeRid: ObjectType.Rid,
        filters:       Filter.Property[],
    ): void {
        for (const rid of linkTypeRids)
            s.links[rid] = withBackingFilters(s.links[rid], objectTypeRid, filters)
    },
}
