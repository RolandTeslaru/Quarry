import type { IconName } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'

/** An object type's pages, in its sidebar: the overview is the default; the others live in `?page=`. */
export const OBJECT_TYPE_PAGES = {
    'overview':    { icon: 'home', label: 'Overview' },
    'properties':  { icon: 'properties', label: 'Properties' },
    'datasources': { icon: 'database', label: 'Datasources' },
} as const satisfies Record<string, { icon: IconName; label: string }>

export type ObjectTypePage = keyof typeof OBJECT_TYPE_PAGES

/** A link type's pages, in its sidebar: the overview is the default; the other lives in `?page=`. */
export const LINK_TYPE_PAGES = {
    'overview':    { icon: 'home', label: 'Overview' },
    'datasources': { icon: 'database', label: 'Datasources' },
} as const satisfies Record<string, { icon: IconName; label: string }>

export type LinkTypePage = keyof typeof LINK_TYPE_PAGES

/** What backs each kind of link, as tables name it, and its icon. */
export const BACKING_LABELS: Record<Ontology.LinkType.Backing['kind'], string> = {
    'foreign-key': 'Foreign key',
    'dataset':     'Join dataset',
    'object':      'Intermediary object type',
}

export const BACKING_ICONS: Record<Ontology.LinkType.Backing['kind'], IconName> = {
    'foreign-key': 'key',
    'dataset':     'th',
    'object':      'cube',
}

/** What each kind of action does, as tables name it. */
export const KIND_LABELS: Record<Ontology.ActionType.Kind, string> = {
    'create':           'Create object',
    'modify':           'Modify object',
    'create-or-modify': 'Modify or create object',
    'delete':           'Delete object',
}
