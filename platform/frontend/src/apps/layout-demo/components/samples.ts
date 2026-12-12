import { z } from 'zod'
import type { IconName } from '@quarry/standard-ui/icons'
import { Foundations, type Library } from '@quarry/shared/domain'
import { WORKSPACE_TABS } from '@/apps/code-workspaces/constants'

const objectViews = {
    properties: { label: 'Properties' },
    links:      { label: 'Links' },
    data:       { label: 'Data' },
}

export const views = {
    ...WORKSPACE_TABS,
    ...objectViews,
}

export const View = z.enum(Foundations.getKeys(views))
export type View = z.infer<typeof View>

interface Resource {
    name:  string
    type:  Library.Resource.Type
    path:  string[]
    views: View[]
}

export const workspace: Resource = {
    name:  'transformations',
    type:  'workspace',
    path:  ['Library', 'OSINT'],
    views: Foundations.getKeys(WORKSPACE_TABS),
}

export const objectType: Resource = {
    name:  'Intermediary',
    type:  'object-type',
    path:  ['Library', 'OSINT', 'Object Types'],
    views: Foundations.getKeys(objectViews),
}



export function getResource(view: View) {
    return view in WORKSPACE_TABS ? workspace : objectType
}



export const icons: Record<View, IconName> = {
    'code':          'code',
    'branches':      'git-branch',
    'checks':        'tick-circle',
    'pull-requests': 'git-pull',
    'settings':      'cog',
    'properties':    'properties',
    'links':         'link',
    'data':          'database',
}

export type TableView = Exclude<View, 'code'>

interface Sample {
    columns: string[]
    rows:    string[][]
}

export const samples: Record<TableView, Sample> = {
    branches: {
        columns: ['Branch', 'Last commit', 'Updated'],
        rows: [
            ['main', 'Clean intermediary names', '12 minutes ago'],
            ['normalize-countries', 'Map country codes', 'Yesterday'],
        ],
    },
    checks: {
        columns: ['Commit', 'Branch', 'Duration', 'Tests', 'Recipes', 'Result'],
        rows: [
            ['Clean intermediary names', 'main', '42s', '11 passed', '13 published', 'Passed'],
            ['Map country codes', 'normalize-countries', '31s', '11 passed', '13 published', 'Passed'],
            ['Read country codes', 'normalize-countries', '14s', '1 failed', 'Skipped', 'Failed'],
            ['Add intermediaries', 'main', '38s', '10 passed', '12 published', 'Passed'],
        ],
    },
    'pull-requests': {
        columns: ['Title', 'Source', 'Target', 'Status'],
        rows: [
            ['Normalize country codes', 'normalize-countries', 'main', 'Open'],
        ],
    },
    settings: {
        columns: ['Setting', 'Value'],
        rows: [
            ['Default branch', 'main'],
            ['Runtime', 'Python 3.12'],
            ['Template', 'Python transforms'],
        ],
    },
    properties: {
        columns: ['Property', 'Type', 'Column', 'Sample value'],
        rows: [
            ['Node ID', 'Integer', 'node_id', '102301'],
            ['Name', 'String', 'name', 'Harbour Trust'],
            ['Name key', 'String', 'name_key', 'HARBOURTRUST'],
            ['Status', 'String', 'status', 'Active'],
            ['Internal ID', 'String', 'internal_id', '24631'],
            ['Country codes', 'String', 'country_codes', 'GBR'],
            ['Source', 'String', 'source', 'Offshore Leaks'],
        ],
    },
    links: {
        columns: ['Link', 'Object type', 'Cardinality'],
        rows: [
            ['Represents', 'Entity', 'Many'],
            ['Based at', 'Address', 'One'],
            ['Managed by', 'Officer', 'Many'],
        ],
    },
    data: {
        columns: ['Node ID', 'Name', 'Country codes', 'Status'],
        rows: [
            ['102301', 'Harbour Trust', 'GBR', 'Active'],
            ['102302', 'Marlin Group', 'BEL', 'Active'],
            ['102303', 'Westhaven', 'USA', 'Inactive'],
        ],
    },
}
