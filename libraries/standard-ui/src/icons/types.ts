import type { ComponentProps } from 'react'
import type { IconName as BlueprintIconName } from '@blueprintjs/icons'
import type { CustomIconName } from './custom'
import type { BrandIconName } from './brands'

/** An icon drawn from paths: Blueprint's, or one of ours on its grids. */
export type PathIconName = BlueprintIconName | CustomIconName

/** Every icon `Icon` draws: the path icons, the brand logos, and `spinner` (the Spinner component). */
export type IconName = PathIconName | BrandIconName | 'spinner'

/**
 * The ways an icon is drawn. `outline` and `filled` are Blueprint's next set, on a 16 px grid; only some icons have a
 * filled one. `classic` is its older set, on a 20 px grid: for app icons, which colour its parts one by one, and for
 * object types and link types.
 */
export type IconDrawing = 'outline' | 'filled' | 'classic'

export type IconPathsLoader = () => Promise<{ default: readonly string[] }>

export interface IconLoaders {
    outline: IconPathsLoader
    filled?: IconPathsLoader
    classic: IconPathsLoader
}

export interface IconProps extends Omit<ComponentProps<'svg'>, 'name' | 'children' | 'viewBox'> {
    name: IconName
    size?: number
    title?: string
    /** Solid, for something that's on, or an icon too small for an outline. An icon with no filled drawing stays outlined. */
    filled?: boolean
    /** Blueprint's older drawing, for an icon that stands for an object type or a link type. */
    classic?: boolean
}
