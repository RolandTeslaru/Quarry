import { isIconName, type IconName, type PathIconName } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'
import { App } from '@/AppKit'

/** The icons an object type can take: things, places, people, documents. */
export const OBJECT_TYPE_ICONS: readonly IconName[] = [
    'cube', 'box', 'person', 'people', 'office', 'home', 'shop', 'globe',
    'map-marker', 'airplane', 'truck', 'train', 'drive-time', 'route', 'satellite', 'oil-field',
    'document', 'clipboard', 'envelope', 'phone', 'id-number', 'credit-card', 'bank-account', 'dollar',
    'calendar', 'flag', 'tag', 'key', 'shield', 'warning-sign', 'lightning', 'wrench',
    'cog', 'database', 'lab-test', 'heart', 'star', 'tree', 'bug', 'link',
]

/**
 * The accents a type can take. One accent gives everything it's drawn in: the tile behind its icon, the icon, and
 * the text colour of a swatch. Whole class names, so Tailwind generates them.
 */
export const TYPE_ACCENTS: Record<string, { tile: string; fill: string; text: string }> = {
    blue:    { tile: 'bg-blue-500/15', fill: 'fill-blue-600', text: 'text-blue-600' },
    sky:     { tile: 'bg-sky-500/15', fill: 'fill-sky-600', text: 'text-sky-600' },
    cyan:    { tile: 'bg-cyan-500/15', fill: 'fill-cyan-600', text: 'text-cyan-600' },
    teal:    { tile: 'bg-teal-500/15', fill: 'fill-teal-600', text: 'text-teal-600' },
    emerald: { tile: 'bg-emerald-500/15', fill: 'fill-emerald-600', text: 'text-emerald-600' },
    lime:    { tile: 'bg-lime-500/15', fill: 'fill-lime-600', text: 'text-lime-600' },
    amber:   { tile: 'bg-amber-500/15', fill: 'fill-amber-600', text: 'text-amber-600' },
    orange:  { tile: 'bg-orange-500/15', fill: 'fill-orange-600', text: 'text-orange-600' },
    red:     { tile: 'bg-red-500/15', fill: 'fill-red-600', text: 'text-red-600' },
    rose:    { tile: 'bg-rose-500/15', fill: 'fill-rose-600', text: 'text-rose-600' },
    violet:  { tile: 'bg-violet-500/15', fill: 'fill-violet-600', text: 'text-violet-600' },
    indigo:  { tile: 'bg-indigo-500/15', fill: 'fill-indigo-600', text: 'text-indigo-600' },
    slate:   { tile: 'bg-slate-500/15', fill: 'fill-slate-600', text: 'text-slate-600' },
}

export const DEFAULT_OBJECT_TYPE_UI: Ontology.ObjectType.Ui = {
    icon:  'cube',
    color: 'blue',
}

interface Props {
    ui:         Ontology.ObjectType.Ui
    /** The tile's size in px; the icon takes 60% of it. */
    size?:      number
    className?: string
}

/**
 * An object or action type's icon on a tile of its accent, as an app's glyph is drawn: the same everywhere it's
 * shown. Saved by name, so an icon or accent this app doesn't know shows as the default.
 */
export function TypeIcon({ ui, size = 20, className }: Props) {
    const icon: PathIconName = isIconName(ui.icon) ? ui.icon : 'cube'
    const accent = TYPE_ACCENTS[ui.color] ?? TYPE_ACCENTS[DEFAULT_OBJECT_TYPE_UI.color]

    return <App.Glyph glyph={{ icon, tile: accent.tile, base: accent.fill }} size={size} className={className} />
}
