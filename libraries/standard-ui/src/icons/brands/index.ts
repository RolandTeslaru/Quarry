import type { ComponentType, SVGProps } from 'react'

// Logos of the systems Quarry connects to, in their own colours. Named as the integrations name them
// (a credential template's `icon`); each loads when first drawn.
export const brandIconLoaders = {
    'azure':        () => import('./azure'),
    'clickhouse':   () => import('./clickhouse'),
    'google-cloud': () => import('./google-cloud'),
    'mongodb':      () => import('./mongodb'),
    'mysql':        () => import('./mysql'),
    'postgres':     () => import('./postgres'),
    's3':           () => import('./s3'),
    'sqlserver':    () => import('./sqlserver'),
} as const satisfies Record<string, () => Promise<{ default: ComponentType<SVGProps<SVGSVGElement>> }>>

export type BrandIconName = keyof typeof brandIconLoaders

export function isBrandIconName(name: string): name is BrandIconName {
    return Object.hasOwn(brandIconLoaders, name)
}
