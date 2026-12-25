type Tint = `--color-${string}`

/** What part of Quarry a schema belongs to: the `by-domain` layout's blocks. */
export type Domain = 'platform' | 'library' | 'data' | 'compute' | 'ontology'

export interface SchemaLook {
    tint:   Tint
    domain: Domain
}

/** Each schema's colour and domain, in the order the migrations create them. */
export const SCHEMAS: Record<string, SchemaLook> = {
    durable:          { tint: '--color-stone-500', domain: 'platform' },
    identity:         { tint: '--color-violet-500', domain: 'platform' },
    library:          { tint: '--color-emerald-500', domain: 'library' },
    gatekeeper:       { tint: '--color-orange-500', domain: 'platform' },
    keychain:         { tint: '--color-amber-500', domain: 'data' },
    catalog:          {
        tint:   '--color-rose-500',
        domain: 'platform',
    },
    datasets:         {
        tint:   '--color-emerald-500',
        domain: 'data',
    },
    data_connection:  { tint: '--color-blue-500', domain: 'data' },
    code_workspace:   { tint: '--color-lime-600', domain: 'compute' },
    forge:            { tint: '--color-yellow-600', domain: 'compute' },
    lineage_explorer: { tint: '--color-sky-500', domain: 'library' },
    object_explorer:  {
        tint:   '--color-orange-600',
        domain: 'ontology',
    },
    constellation:    {
        tint:   '--color-cyan-600',
        domain: 'ontology',
    },
    dossier:          {
        tint:   '--color-indigo-600',
        domain: 'library',
    },
    ontology:         { tint: '--color-cyan-500', domain: 'ontology' },
    holocron:         { tint: '--color-red-500', domain: 'ontology' },
    audit:            { tint: '--color-slate-500', domain: 'platform' },
}

// A schema added since this list was written: drawn grey, with the platform's.
const UNLISTED: SchemaLook = {
    tint:   '--color-neutral-500',
    domain: 'platform',
}

export const getSchemaLook = (schema: string): SchemaLook => SCHEMAS[schema] ?? UNLISTED

/** The `by-domain` layout's blocks, row by row. */
export const DOMAIN_ROWS: Domain[][] = [
    ['platform', 'library', 'data'],
    ['compute', 'ontology'],
]
