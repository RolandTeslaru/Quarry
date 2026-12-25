import type { Library } from '@quarry/shared/domain'

/** Each resource type's codicon (the icons in VS Code's `$(name)` syntax). */
export const TYPE_ICONS: Record<Library.Resource.Type, string> = {
    'project':             'repo',
    'folder':              'folder',
    'dataset':             'table',
    'mediaset':            'file-media',
    'source':              'database',
    'credential':          'key',
    'workspace':           'code',
    'lineage-exploration': 'type-hierarchy',
    'object-exploration':  'filter',
    'constellation':       'graph',
    'dossier':             'repo',
    'schedule':            'calendar',
    'object-type':         'symbol-class',
    'link-type':           'link',
    'action-type':         'send',
}

export const TYPE_LABELS: Record<Library.Resource.Type, string> = {
    'project':             'project',
    'folder':              'folder',
    'dataset':             'dataset',
    'mediaset':            'mediaset',
    'source':              'source',
    'credential':          'credential',
    'workspace':           'code workspace',
    'lineage-exploration': 'lineage exploration',
    'object-exploration':  'object exploration',
    'constellation':       'constellation',
    'dossier':             'dossier',
    'schedule':            'schedule',
    'object-type':         'object type',
    'link-type':           'link type',
    'action-type':         'action type',
}
