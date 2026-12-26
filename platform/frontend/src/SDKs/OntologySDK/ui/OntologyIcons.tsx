import { isIconName, type IconName, type PathIconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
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

// `text` is lighter on dark, where 600 is too dim on its tint; `solid` stays 600 in both, under a white icon.
// `inverse` is the other way round, for a dark tile on light and a light one on dark.
export const TYPE_ACCENTS: Record<string, { tile: string; solid: string; text: string; inverse: string }> = {
    blue:    { tile: 'bg-blue-500/15', solid: 'bg-blue-600', text: 'text-blue-600 dark:text-blue-400', inverse: 'text-blue-400 dark:text-blue-600' },
    sky:     { tile: 'bg-sky-500/15', solid: 'bg-sky-600', text: 'text-sky-600 dark:text-sky-400', inverse: 'text-sky-400 dark:text-sky-600' },
    cyan:    { tile: 'bg-cyan-500/15', solid: 'bg-cyan-600', text: 'text-cyan-600 dark:text-cyan-400', inverse: 'text-cyan-400 dark:text-cyan-600' },
    teal:    { tile: 'bg-teal-500/15', solid: 'bg-teal-600', text: 'text-teal-600 dark:text-teal-400', inverse: 'text-teal-400 dark:text-teal-600' },
    emerald: { tile: 'bg-emerald-500/15', solid: 'bg-emerald-600', text: 'text-emerald-600 dark:text-emerald-400', inverse: 'text-emerald-400 dark:text-emerald-600' },
    lime:    { tile: 'bg-lime-500/15', solid: 'bg-lime-600', text: 'text-lime-600 dark:text-lime-400', inverse: 'text-lime-400 dark:text-lime-600' },
    amber:   { tile: 'bg-amber-500/15', solid: 'bg-amber-600', text: 'text-amber-600 dark:text-amber-400', inverse: 'text-amber-400 dark:text-amber-600' },
    orange:  { tile: 'bg-orange-500/15', solid: 'bg-orange-600', text: 'text-orange-600 dark:text-orange-400', inverse: 'text-orange-400 dark:text-orange-600' },
    red:     { tile: 'bg-red-500/15', solid: 'bg-red-600', text: 'text-red-600 dark:text-red-400', inverse: 'text-red-400 dark:text-red-600' },
    rose:    { tile: 'bg-rose-500/15', solid: 'bg-rose-600', text: 'text-rose-600 dark:text-rose-400', inverse: 'text-rose-400 dark:text-rose-600' },
    violet:  { tile: 'bg-violet-500/15', solid: 'bg-violet-600', text: 'text-violet-600 dark:text-violet-400', inverse: 'text-violet-400 dark:text-violet-600' },
    indigo:  { tile: 'bg-indigo-500/15', solid: 'bg-indigo-600', text: 'text-indigo-600 dark:text-indigo-400', inverse: 'text-indigo-400 dark:text-indigo-600' },
    slate:   { tile: 'bg-slate-500/15', solid: 'bg-slate-600', text: 'text-slate-600 dark:text-slate-400', inverse: 'text-slate-400 dark:text-slate-600' },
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



export function ObjectTypeIcon({ className, ...props }: Props) {
    return <TypeGlyph {...props} className={cn('border border-current/60', className)} />
}



export function ObjectInstanceIcon(props: Props) {
    return <TypeGlyph {...props} solid />
}



export function ActionTypeIcon(props: Props) {
    return <TypeGlyph {...props} />
}



function TypeGlyph({ ui, size = 20, className, solid = false }: Props & { solid?: boolean }) {

    const icon: PathIconName = isIconName(ui.icon) ? ui.icon : 'cube'
    const accent             = TYPE_ACCENTS[ui.color] ?? TYPE_ACCENTS[DEFAULT_OBJECT_TYPE_UI.color]

    return (
        <App.Glyph
            glyph={{
                icon,
                tile: solid ? accent.solid : accent.tile,
                // Its own colour, not the svg's: menus recolour the svgs in their items.
                base: solid ? 'fill-white' : cn('fill-current', accent.text),
            }}
            size={size}
            className={cn(accent.text, className)}
        />
    )
}
