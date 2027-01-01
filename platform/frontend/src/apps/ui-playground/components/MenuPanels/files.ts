import type { Library } from '@quarry/shared/domain'

export interface SampleFile {
    id:     string
    name:   string
    type:   Library.Resource.Type

    // What breaks without it.
    usedBy: SampleUse[]
}

interface SampleUse {
    name: string
    type: Library.Resource.Type
}

export const SAMPLE_FILES: SampleFile[] = [
    {
        id:     'flights',
        name:   'Flights 2026',
        type:   'dataset',
        usedBy: [
            { name: 'Flight',         type: 'object-type' },
            { name: 'Nightly import', type: 'schedule' },
            { name: 'Route cleanup',  type: 'workspace' },
        ],
    },
    {
        id:     'network',
        name:   'Ownership network',
        type:   'constellation',
        usedBy: [],
    },
    {
        id:     'briefing',
        name:   'Monday briefing',
        type:   'dossier',
        usedBy: [],
    },
    {
        id:     'scans',
        name:   'Passport scans',
        type:   'mediaset',
        usedBy: [
            { name: 'Person', type: 'object-type' },
        ],
    },
]
