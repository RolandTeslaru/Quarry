import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Tooltip } from '@quarry/standard-ui/foundations/Tooltip'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { AuthSDK } from '@/SDKs/AuthSDK/sdk'
import { DockSDK } from '@/SDKs/DockSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { useTask } from '@/hooks/useTask'
import { App } from '@/AppKit'
import { ErrorNotice } from '@/components/ErrorNotice'
import { APPS } from './apps'
import { Launchpad } from './Launchpad'
import { applyTheme, readTheme, writeTheme, type Theme } from './preferences'

// Collapsing only animates the width; everything keeps its position, so icons
// never move. Text fades out at once on collapse, and fades in once the width
// has mostly grown on expand. Below `sm` the Dock is always the icon strip.
const COLLAPSIBLE = cn(
    'whitespace-nowrap transition-[opacity,visibility] duration-150 delay-100',
    'group-data-[expanded=false]:invisible group-data-[expanded=false]:opacity-0 group-data-[expanded=false]:delay-0',
    'max-sm:invisible max-sm:opacity-0',
)

// Every link's icon sits in a 32px slot (`NavIcon`): app glyphs fill it, 16px icons are
// centred in it. With a row's 12px padding, every icon is centred on the collapsed
// strip's middle (28px).
const NAV_LINK = cn(
    'flex items-center gap-2 py-1 text-[13px] text-foreground no-underline',
    'hover:bg-muted hover:text-foreground hover:no-underline',
)

// Edge to edge; the current one is sunk into the Dock, darker than it.
const NAV_ROW = cn(
    NAV_LINK,
    'px-3 data-[status=active]:bg-black/30 data-[status=active]:font-medium',
)

interface DockProps {
    expanded: boolean
    onToggle: () => void
}

/** The shell's navigation: a narrow icon strip, expandable to labels and the project list. */
export function Dock({ expanded, onToggle }: DockProps) {
    const [theme, setTheme] = useState(readTheme)

    // Before paint, so a reload never flashes the other theme.
    useLayoutEffect(() => {
        applyTheme(theme)
    }, [theme])

    function changeTheme(next: Theme) {
        setTheme(next)
        writeTheme(next)
    }

    return (
        <aside
            data-expanded={expanded}
            aria-label='Workspace'
            className={cn(
                // Always dark: on a light page, `.dark` here switches the palette for the Dock only.
                theme === 'light' && 'dark',
                'surface-panel group flex h-full w-(--dock-width) shrink-0 flex-col overflow-hidden',
                'border-r border-r-separator pb-3 text-foreground',
                'transition-[width] duration-200 ease-out motion-reduce:transition-none',
            )}
        >
            <div className='flex h-(--shell-bar-size) shrink-0 items-center gap-1.5 px-2 max-sm:hidden'>
                <Button
                    variant='minimal'
                    icon={
                        <Icon
                            name={expanded ? 'double-chevron-left' : 'double-chevron-right'}
                            size={20}
                            className='size-5'
                        />
                    }
                    aria-label={expanded ? 'Collapse Dock' : 'Expand Dock'}
                    aria-expanded={expanded}
                    className='size-10 shrink-0 justify-center text-muted-foreground'
                    onClick={onToggle}
                />
                <Brand />
            </div>

            <nav className='flex flex-col gap-0.5'>
                <LaunchpadItem expanded={expanded} />

                <AppList expanded={expanded} />
            </nav>

            <ProjectList />

            <ThemeSelect theme={theme} onChange={changeTheme} />

            <DockFooter />
        </aside>
    )
}

function Brand() {
    return (
        <Link
            to='/library'
            aria-label='Quarry'
            className={cn(COLLAPSIBLE, 'flex min-w-0 flex-1 items-center justify-center pr-[46px] text-foreground no-underline hover:text-foreground hover:no-underline')}
        >
            {/* The right padding balances the toggle and its gap to centre the wordmark. */}
            <span className='font-title text-[18px] leading-none'>QUARRY</span>
        </Link>
    )
}

interface NavIconProps {
    children: ReactNode
}

/** A link's 32px icon slot. */
function NavIcon({ children }: NavIconProps) {
    return <span className='flex size-8 shrink-0 items-center justify-center'>{children}</span>
}

interface AppListProps {
    expanded: boolean
}

/** The pinned apps, in the order they were pinned, then the open app if it isn't one of them. */
function AppList({ expanded }: AppListProps) {
    const pinnedApps = DockSDK.useStore(state => state.pinnedApps)

    function getPosition(app: App.Definition) {
        const index = pinnedApps.indexOf(app.to)

        return index === -1 ? pinnedApps.length : index
    }

    const apps = [...APPS].sort((a, b) => getPosition(a) - getPosition(b))

    return (
        <div className='mt-4'>
            {apps.map(app => (
                <AppSlot key={app.to} pinned={pinnedApps.includes(app.to)}>
                    <DockLink app={app} expanded={expanded} />
                </AppSlot>
            ))}
        </div>
    )
}

interface AppSlotProps {
    pinned:   boolean
    children: ReactNode
}

/** Holds an app's link, which slides in from the left once the app is pinned or open, and back out after. */
function AppSlot({ pinned, children }: AppSlotProps) {
    // Every app is mounted, and an open one is known by its link's own active state, so leaving animates too.
    return (
        <div
            data-pinned={pinned}
            className={cn(
                'group/slot grid grid-rows-[0fr]',
                'data-[pinned=true]:grid-rows-[1fr] has-data-[status=active]:grid-rows-[1fr]',
                'transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none',
            )}
        >
            <div
                className={cn(
                    'invisible min-h-0 -translate-x-full overflow-hidden',
                    'group-data-[pinned=true]/slot:visible group-data-[pinned=true]/slot:translate-x-0',
                    'group-has-data-[status=active]/slot:visible group-has-data-[status=active]/slot:translate-x-0',
                    'transition-[translate,visibility] duration-300 ease-out motion-reduce:transition-none',
                )}
            >
                {children}
            </div>
        </div>
    )
}

interface DockLinkProps {
    app:      App.Definition
    expanded: boolean
}

/** An app's link; collapsed, it shows only its icon and names itself in a tooltip. */
function DockLink({ app, expanded }: DockLinkProps) {
    return (
        <Tooltip.Root open={expanded ? false : undefined}>
            <Tooltip.Trigger asChild>
                <Link
                    to={app.to}
                    aria-label={app.label}
                    className={cn(NAV_ROW, 'mb-0.5')}
                >
                    <NavIcon>
                        {/* One neutral tile for every app, so the marks carry the colour. */}
                        <App.Glyph glyph={app.glyph} size={28} className='rounded-sm bg-white/5' />
                    </NavIcon>
                    <span className={COLLAPSIBLE}>{app.label}</span>
                </Link>
            </Tooltip.Trigger>
            <Tooltip.Content side='right'>{app.label}</Tooltip.Content>
        </Tooltip.Root>
    )
}

interface LaunchpadItemProps {
    expanded: boolean
}

/** Opens the Launchpad; styled like a navigation link. */
function LaunchpadItem({ expanded }: LaunchpadItemProps) {
    return (
        <Tooltip.Root open={expanded ? false : undefined}>
            <Launchpad>
                <Tooltip.Trigger asChild>
                    <button type='button' aria-label='Launchpad' className={cn(NAV_ROW, 'w-full cursor-pointer text-left')}>
                        <NavIcon><Icon name='layout-grid' className='text-muted-foreground' /></NavIcon>
                        <span className={COLLAPSIBLE}>Launchpad</span>
                    </button>
                </Tooltip.Trigger>
            </Launchpad>
            <Tooltip.Content side='right'>Launchpad</Tooltip.Content>
        </Tooltip.Root>
    )
}

function ProjectList() {
    const [projects] = LibrarySDK.useWith(
        LibrarySDK.selectors.projects,
        query => [query.project.list],
    )

    return (
        <div className={cn(COLLAPSIBLE, 'flex min-h-0 flex-col')}>
            <div className='mt-8 px-5 py-3 text-[11px] font-semibold tracking-wider uppercase text-muted-foreground'>
                PROJECTS
            </div>

            <nav className='flex min-h-0 flex-col gap-0.5 overflow-y-auto'>
                {projects.map(project => (
                    <Link
                        key={project.rid}
                        to='/library/$rid'
                        params={{ rid: project.rid }}
                        className={NAV_ROW}
                    >
                        <NavIcon><Icon name='folder-close' className='text-muted-foreground' /></NavIcon>
                        <span className='truncate'>{project.name}</span>
                    </Link>
                ))}

                {projects.length === 0 && (
                    <span className='px-5 py-1 text-xs text-muted-foreground'>Your projects will appear here.</span>
                )}
            </nav>
        </div>
    )
}

const THEMES: { value: Theme; label: string; icon: IconName }[] = [
    { value: 'light', label: 'Light', icon: 'flash' },
    { value: 'dark', label: 'Dark', icon: 'moon' },
]

interface ThemeSelectProps {
    theme:    Theme
    onChange: (theme: Theme) => void
}

/** Light or dark for the whole workspace; remembered per browser, the system's until chosen. */
function ThemeSelect({ theme, onChange }: ThemeSelectProps) {
    function changeTheme(value: string) {
        const next = THEMES.find(option => option.value === value)

        if (!next)
            return

        onChange(next.value)
    }

    return (
        <div className={cn(COLLAPSIBLE, 'mt-auto flex items-center gap-2 px-3.5 pt-5')}>
            <span className='text-xs text-muted-foreground'>Theme</span>
            <Select.Root value={theme} onValueChange={changeTheme}>
                <Select.Trigger size='sm' aria-label='Theme' className='flex-1'>
                    <Select.Value />
                </Select.Trigger>
                <Select.Content>
                    {THEMES.map(option => (
                        <Select.Item key={option.value} value={option.value}>
                            <Icon name={option.icon} />
                            {option.label}
                        </Select.Item>
                    ))}
                </Select.Content>
            </Select.Root>
        </div>
    )
}

function DockFooter() {
    const user = AuthSDK.useStore(state => state.user)
    const [task, withTask] = useTask()

    const profile = (
        <>
            <div
                title={user?.displayName}
                className='grid size-[30px] shrink-0 place-items-center rounded-full bg-muted text-xs'
            >
                {user?.displayName.slice(0, 1).toUpperCase() ?? 'Q'}
            </div>
            <div className={cn(COLLAPSIBLE, 'min-w-0 flex-1')}>
                <div className='truncate text-sm'>{user?.displayName}</div>
                <div className='text-xs text-muted-foreground'>{user?.workspaceRole}</div>
            </div>
        </>
    )

    return (
        <>
            <div className='flex items-center gap-1 px-2 pt-4'>
                {/* Their own profile, in Directory. */}
                {user
                    ? (
                        <Link
                            to='/directory/users/$rid'
                            params={{ rid: user.rid }}
                            className={cn(NAV_LINK, 'min-w-0 flex-1 gap-2.5 rounded px-1.5')}
                        >
                            {profile}
                        </Link>
                    )
                    : <div className='flex min-w-0 flex-1 items-center gap-2.5 px-1.5'>{profile}</div>}
                <Button
                    variant='minimal'
                    icon='log-out'
                    aria-label='Sign out'
                    loading={task.pending}
                    className={cn(COLLAPSIBLE, 'shrink-0 text-muted-foreground')}
                    onClick={withTask(AuthSDK.actions.logout)}
                />
            </div>

            <div className={cn(COLLAPSIBLE, 'px-2')}>
                <ErrorNotice error={task.error} />
            </div>
        </>
    )
}
