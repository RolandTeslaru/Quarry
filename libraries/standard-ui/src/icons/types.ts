import type { ComponentProps } from 'react'
import type { IconName as BlueprintIconName } from '@blueprintjs/icons'
import type { CustomIconName } from './custom'
import type { BrandIconName } from './brands'

/** An icon drawn from paths: Blueprint's, or one of ours on its grids. */
export type PathIconName = BlueprintIconName | CustomIconName

/** Every icon `Icon` draws: the path icons, the brand logos, and `spinner` (the Spinner component). */
export type IconName = PathIconName | BrandIconName | 'spinner'

export type IconGrid = 16 | 20

export type IconPathsLoader = () => Promise<{ default: readonly string[] }>

export interface IconProps extends Omit<ComponentProps<'svg'>, 'name' | 'children' | 'viewBox'> {
    name: IconName
    size?: number
    title?: string
}
