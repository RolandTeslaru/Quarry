import type { Library } from '@quarry/shared/domain'

/** Each resource type's codicon (the icons in VS Code's `$(name)` syntax). */
export const TYPE_ICONS: Record<Library.Resource.Type, string> = {
    'project':    'repo',
    'folder':     'folder',
    'dataset':    'table',
    'source':     'database',
    'credential': 'key',
    'workspace':  'code',
    'lineage-exploration': 'type-hierarchy',
    'object-type': 'symbol-class',
    'link-type':   'link',
    'action-type': 'send',
}

export const TYPE_LABELS: Record<Library.Resource.Type, string> = {
    'project':    'project',
    'folder':     'folder',
    'dataset':    'dataset',
    'source':     'source',
    'credential': 'credential',
    'workspace':  'code workspace',
    'lineage-exploration': 'lineage exploration',
    'object-type': 'object type',
    'link-type':   'link type',
    'action-type': 'action type',
}
