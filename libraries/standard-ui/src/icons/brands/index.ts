import type { ComponentType, SVGProps } from 'react'

// Logos of the systems Quarry connects to, in their own colours. Named as the integrations name them
// (a credential template's `icon`); each loads when first drawn.
export const brandIconLoaders = {
    'clickhouse': () => import('./clickhouse'),
    'mysql':      () => import('./mysql'),
    'postgres':   () => import('./postgres'),
    's3':         () => import('./s3'),
    'sqlserver':  () => import('./sqlserver'),
} as const satisfies Record<string, () => Promise<{ default: ComponentType<SVGProps<SVGSVGElement>> }>>

export type BrandIconName = keyof typeof brandIconLoaders

export function isBrandIconName(name: string): name is BrandIconName {
    return Object.hasOwn(brandIconLoaders, name)
}
