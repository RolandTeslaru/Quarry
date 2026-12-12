import { Glyph, type GlyphDefinition } from './glyph/Glyph'
import { Nav } from './nav'
import { Pending } from './pending'
import { Background, Content, LeftNav, LeftSidebar, Overlay, RightSidebar, Root, SafeArea, useApp } from './layout'
import { Float } from './float'
import type { Definition as DefinitionD } from './definition'

export { Home } from './home'

/** Quarry's app design language: every app's layout is built from these parts. */
export const App = {
    Root,
    Pending,
    Background,
    SafeArea,
    Overlay,
    Nav,
    Float,
    LeftNav,
    LeftSidebar,
    RightSidebar,
    Content,
    Glyph,
    useApp,
}

export namespace App {
    export type Definition = DefinitionD
    export type Glyph = GlyphDefinition
}
