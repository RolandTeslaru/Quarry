import { createContext, useContext, type ComponentProps } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tooltip } from '@quarry/standard-ui/foundations/Tooltip'
import type { IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Definition } from './definition'

const AppContext = createContext<Definition | null>(null)

/** The app this is rendered in — its definition, from `App.Root`. */
export function useApp(): Definition {
    const app = useContext(AppContext)

    if (!app)
        throw new Error('useApp needs an App.Root above it — the app\'s layout route (routes/route.tsx)')

    return app
}

interface RootProps extends ComponentProps<'div'> {
    app: Definition
}

/**
 * The app itself: rendered once, by the app's layout route (`routes/route.tsx`),
 * around every page of the app — so moving between them keeps it mounted.
 * Provides the app's definition (`App.useApp`).
 *
 * It fills the whole viewport, under the shell's sidebar, and is the app's
 * background layer: a page renders its background here, then its `Overlay`.
 */
export function Root({ app, className, ...props }: RootProps) {
    return (
        <AppContext.Provider value={app}>
            <div
                data-slot='app'
                className={cn('relative isolate h-full min-h-0 [--app-nav-height:var(--shell-bar-size)]', className)}
                {...props}
            />
        </AppContext.Provider>
    )
}

/** The app's background layer — a colour, a graph canvas: the whole viewport, under the shell's sidebar and the overlay. */
export function Background({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-background'
            className={cn('absolute inset-0', className)}
            {...props}
        />
    )
}

/**
 * Keeps what it holds clear of the shell's sidebar, flat along the app's left edge: padded by
 * `--shell-sidebar-width`, so it moves as the sidebar expands. A background around it still reaches under the sidebar.
 */
export function SafeArea({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-safe-area'
            className={cn(
                'pl-(--shell-sidebar-width) transition-[padding] duration-200 ease-out motion-reduce:transition-none',
                className,
            )}
            {...props}
        />
    )
}

/**
 * The app's layout, flat, as Foundry's: the nav across the top; below it, left to right:
 * LeftSidebar · Content · RightSidebar, each meeting the next on a 1px line, flush with the shell's sidebar.
 * The sidebars stay put; only the content scrolls. A page renders the parts it fills; they place themselves
 * by grid area, so any can be left out and its column collapses. A canvas app floats its parts over its
 * background instead: `App.Float`.
 */
export function Overlay({ className, ...props }: ComponentProps<'div'>) {
    return (
        <SafeArea
            data-slot='app-overlay'
            className={cn(
                `relative grid h-full min-h-0
                grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)]
                [grid-template-areas:'nav_nav_nav'_'left_content_right']`,
                className,
            )}
            {...props}
        />
    )
}

/** Icon strip choosing what the left sidebar shows — vertical tabs, along the sidebar's left edge. */
function LeftNavRoot({ className, ...props }: ComponentProps<'nav'>) {
    return (
        <nav
            data-slot='app-left-nav'
            className={cn('flex w-(--app-nav-height) shrink-0 flex-col items-center gap-1 border-r py-2', className)}
            {...props}
        />
    )
}

interface LeftNavItemProps {
    icon:      IconName
    label:     string
    active?:   boolean
    disabled?: boolean
    onSelect:  () => void
}

/** One tab in the left nav: an icon button, named in a tooltip. */
function LeftNavItem({ icon, label, active = false, disabled = false, onSelect }: LeftNavItemProps) {
    return (
        <Tooltip.Root>
            {/* The span triggers the tooltip: a disabled button gets no pointer events. */}
            <Tooltip.Trigger asChild>
                <span className='inline-flex'>
                    <Button
                        variant='minimal'
                        icon={icon}
                        aria-label={label}
                        aria-pressed={active}
                        disabled={disabled}
                        className={cn('size-10 justify-center', active && 'bg-muted text-foreground')}
                        onClick={onSelect}
                    />
                </span>
            </Tooltip.Trigger>
            <Tooltip.Content side='right'>{label}</Tooltip.Content>
        </Tooltip.Root>
    )
}

export const LeftNav = Object.assign(LeftNavRoot, {
    Item: LeftNavItem,
})

/** The panel at the left, scrolling on its own. With a left nav, it's a row: the nav, then what it selects. */
export function LeftSidebar({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-left-sidebar'
            className={cn('surface-panel flex min-h-0 flex-col overflow-y-auto border-r [grid-area:left]', className)}
            {...props}
        />
    )
}

/** Properties or details of the selection, toggled from the nav: the panel at the right. */
export function RightSidebar({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-right-sidebar'
            className={cn('surface-panel min-h-0 w-80 overflow-y-auto border-l [grid-area:right]', className)}
            {...props}
        />
    )
}

/** The main view, between the sidebars and below the nav, scrolling on its own. */
function ContentRoot({ className, ...props }: ComponentProps<'main'>) {
    return (
        <main
            data-slot='app-content'
            className={cn('surface-content flex min-h-0 min-w-0 flex-col overflow-auto [grid-area:content]', className)}
            {...props}
        />
    )
}

/** The heading of a page or tab inside the app's content. */
function ContentTitle({ className, ...props }: ComponentProps<'h2'>) {
    return (
        <h2
            data-slot='app-content-title'
            className={cn('text-2xl font-semibold tracking-tight text-foreground', className)}
            {...props}
        />
    )
}

/** A toolbar pinned to the top of the content as it scrolls. */
function ContentToolbar({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-content-toolbar'
            className={cn('surface-panel sticky top-0 z-10 flex h-10 shrink-0 items-center gap-2 border-b px-4', className)}
            {...props}
        />
    )
}

export const Content = Object.assign(ContentRoot, {
    Title: ContentTitle,
    Toolbar: ContentToolbar,
})
