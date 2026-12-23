import type { ComponentProps } from 'react'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Overlay as OverlayKit } from '@/components/overlay'
import { SafeArea } from './layout'
import { NAV_PARTS } from './nav'
import { Toolbar } from './toolbar'

/**
 * The app's overlay layer, for an app whose background is its work (a canvas, under `App.Background`): its
 * parts float over it as panels. Its grid: the nav floats across the top; below it, the toolbar at the left,
 * the right sidebar at the right. A page renders the parts it fills; they place themselves by grid area.
 * Clicks outside the parts reach the background.
 */
function Overlay({ className, ...props }: ComponentProps<'div'>) {
    return (
        <SafeArea
            data-slot='app-overlay'
            className={cn(
                // Clear of the shell's sidebar by a gap, as the panels are of each other. A floating nav is a
                // step slimmer than the flat one: it's over the canvas, not part of the frame.
                `pointer-events-none relative grid h-full min-h-0 gap-y-surface-gap pr-surface-gap *:pointer-events-auto
                pl-[calc(var(--shell-sidebar-width)+var(--surface-gap))] [--app-nav-height:--spacing(12)]
                grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)]
                [grid-template-areas:'nav_nav_nav'_'left_content_right']`,
                className,
            )}
            {...props}
        />
    )
}

/** The top row, when the nav is only as wide as what it holds. Clicks beside it reach the background. */
function Header({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-header'
            className={cn(
                `pointer-events-none! flex items-center gap-3 [grid-area:nav]
                *:pointer-events-auto *:data-[slot=app-nav]:min-w-0`,
                className,
            )}
            {...props}
        />
    )
}

/** The top bar, one panel floating over the background: `Start` at the left, `End` at the right. */
function NavRoot({ className, ...props }: ComponentProps<'div'>) {
    return (
        <OverlayKit.Panel
            data-slot='app-nav'
            className={cn('z-10 mt-surface-gap flex h-(--app-nav-height) items-center justify-between gap-3 [grid-area:nav]', className)}
            {...props}
        />
    )
}

/** Details beside the canvas (a legend), toggled from the nav; a floating panel at the right. */
function RightSidebar({ className, ...props }: ComponentProps<'div'>) {
    return (
        <OverlayKit.Panel
            data-slot='app-right-sidebar'
            className={cn('mb-surface-gap ml-surface-gap min-h-0 w-80 overflow-y-auto [grid-area:right]', className)}
            {...props}
        />
    )
}

/** `App.Float`: an app's parts floating over its background, as Lineage Explorer's over its graph. */
export const Float = {
    Overlay,
    Header,
    Nav: Object.assign(NavRoot, NAV_PARTS),
    RightSidebar,
    Toolbar,
}
