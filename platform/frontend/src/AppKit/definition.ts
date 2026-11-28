import type { LinkProps, ToOptions } from '@tanstack/react-router'
import type { Library, Platform } from '@quarry/shared/domain'
import type { GlyphDefinition } from './glyph/Glyph'

/** What the shell knows about an app: how to show it, where it starts, and what it opens. */
export interface Definition {
    /** Its id in the platform's registry (Platform.Application.Id) — how the server knows it. */
    id:           Platform.Application.Id
    label:        string
    /** One or two sentences: what the app is for. Under its name on its home screen. */
    description:  string
    /** Its coloured icon: header square, Launchpad, sidebar. */
    glyph:        GlyphDefinition
    /** The app's home route (`/<app>`), opened from the launcher and the sidebar. */
    to:           LinkProps['to']
    /** Listed in the workspace sidebar. */
    inNavigation: boolean
    /** Its home screen's look; apps without one (the Library's home is its explorer) leave it out. */
    home?:        HomeLook
    /**
     * Marks for resource types it handles that aren't drawn as its own glyph: an Ontology Studio link type is a
     * link, an action type a gavel. A type it opens without one here is drawn as its glyph.
     */
    typeGlyphs?:  Partial<Record<Library.Resource.Type, GlyphDefinition>>
    /** The resource types this app opens, and the route each one opens at. */
    opens:        Partial<Record<Library.Resource.Type, (rid: Library.Resource.Rid) => ToOptions>>
    /**
     * The resource types it opens in a dialog, over whatever page they're opened from (the Library), instead of
     * at a route. Each imports the app's SDK only when it's called, as `creates` does.
     */
    opensDialog?: Partial<Record<Library.Resource.Type, (rid: Library.Resource.Rid) => Promise<void>>>
    /**
     * The resource types it creates, from the Library's New menu. `open` imports the app's SDK only once
     * it's chosen: definitions import no app code, so the main bundle doesn't grow with the apps.
     */
    creates?:     Partial<Record<Library.Resource.Type, Creator>>
    /** The New menu's heading over what it creates, when it creates several; its label if left out. */
    createsLabel?: string
}

/** A resource type an app creates: its name in the New menu, and its create dialog, for a new one in a folder. */
export interface Creator {
    label: string
    open:  (parentRid: Library.Resource.Rid) => Promise<void>
}

/** The dither behind an app's home header: the app's tint, and how its waves move. */
export interface HomeLook {
    /** A palette variable, e.g. `--color-sky-600` — the app's own colour, not `--primary`. */
    tint:  `--color-${string}`
    wave?: {
        speed?:     number
        frequency?: number
        amplitude?: number
        /** Colour steps in the dither: fewer is coarser. */
        steps?:     number
    }
}
