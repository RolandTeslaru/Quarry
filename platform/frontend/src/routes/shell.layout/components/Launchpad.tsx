import { useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Collapsible } from '@quarry/standard-ui/foundations/collapsible'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Tooltip } from '@quarry/standard-ui/foundations/Tooltip'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { App } from '@/AppKit'
import { DockSDK } from '@/SDKs/DockSDK/sdk'
import { APPS } from './apps'

/** The headings, down the first column then the second. Development is apart, in its drawer. */
const GROUPS: App.Definition['group'][] = ['Data', 'Ontology', 'Transform', 'Workspace']

interface Props {
    /** The trigger, rendered as-is (the Dock's "Launchpad" item). */
    children: ReactNode
}

/** The Launchpad: every registered app, by group, each opening the app's home. */
export function Launchpad({ children }: Props) {
    const [open, setOpen] = useState(false)

    function close() {
        setOpen(false)
    }

    // Radix skips links, so it would start on the first app's star.
    function focusPanel(event: Event) {
        const panel = event.currentTarget as HTMLElement

        event.preventDefault()
        panel.focus()
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                {children}
            </Popover.Trigger>
            <Popover.Content
                side='right'
                align='start'
                sideOffset={12}
                onOpenAutoFocus={focusPanel}
                // Opaque: a panel this large shows the page through it as smudges.
                className='w-120 bg-popover p-3 backdrop-blur-none [--floating-pointer-background:var(--popover)]'
            >
                <h2 className='flex items-center gap-2 px-2 pb-3 text-sm font-semibold'>
                    <Icon name='rocket-slant' size={16} className='shrink-0' />
                    Launchpad
                </h2>

                <div className='columns-2 gap-3'>
                    {GROUPS.map(group => (
                        <section key={group} className='break-inside-avoid pb-3'>
                            <h3 className='type-column-header px-2 pb-1'>{group}</h3>
                            <AppLinks group={group} onOpen={close} />
                        </section>
                    ))}
                </div>

                <DevelopmentDrawer onOpen={close} />
            </Popover.Content>
        </Popover.Root>
    )
}

interface DevelopmentDrawerProps {
    onOpen: () => void
}

/** The apps for working on Quarry itself, along the panel's bottom edge; shut each time the Launchpad opens. */
function DevelopmentDrawer({ onOpen }: DevelopmentDrawerProps) {
    return (
        <Collapsible.Root className='-mx-3 -mb-3 border-t px-3 py-2'>
            <Collapsible.Trigger className='group type-column-header flex w-full cursor-pointer items-center gap-1.5 rounded px-2 py-1.5 hover:bg-muted'>
                <Icon name='chevron-right' className='transition-transform group-data-[state=open]:rotate-90' />
                Development
            </Collapsible.Trigger>

            <Collapsible.Content>
                <div className='grid grid-cols-2 gap-x-3 pt-1'>
                    <AppLinks group='Development' onOpen={onOpen} />
                </div>
            </Collapsible.Content>
        </Collapsible.Root>
    )
}

interface AppLinksProps {
    group:  App.Definition['group']
    onOpen: () => void
}

function AppLinks({ group, onOpen }: AppLinksProps) {
    const apps = APPS.filter(app => app.group === group)

    return apps.map(app => (
        <AppLink key={app.to} app={app} onOpen={onOpen} />
    ))
}

interface AppLinkProps {
    app:    App.Definition
    onOpen: () => void
}

function AppLink({ app, onOpen }: AppLinkProps) {
    return (
        <div className='group/app relative rounded hover:bg-muted'>
            <Link
                to={app.to}
                onClick={onOpen}
                className='type-body flex items-center gap-2.5 rounded py-1 pr-8 pl-2 no-underline hover:text-foreground hover:no-underline'
            >
                {/* The Dock's neutral tile, in either theme. */}
                <App.Glyph glyph={app.glyph} size={28} className='rounded-sm bg-secondary' />
                <span className='truncate'>{app.label}</span>
            </Link>

            <PinButton app={app} />
        </div>
    )
}

interface PinButtonProps {
    app: App.Definition
}

/** Pins the app to the Dock: a grey star while the row is hovered, a gold one once it's pinned. */
function PinButton({ app }: PinButtonProps) {
    const pinned = DockSDK.useStore(state => state.pinnedApps.includes(app.to))

    function togglePin() {
        if (pinned)
            DockSDK.actions.unpin(app)
        else
            DockSDK.actions.pin(app)
    }

    return (
        <Tooltip.Root>
            <Tooltip.Trigger asChild>
                <Button
                    variant='minimal'
                    size='icon-xs'
                    icon={pinned ? 'star' : 'star-empty'}
                    aria-label={`Pin ${app.label} to the Dock`}
                    aria-pressed={pinned}
                    className={cn(
                        'absolute top-1.5 right-1.5',
                        pinned
                            ? 'text-amber-500 dark:text-amber-400'
                            : 'text-muted-foreground opacity-0 group-hover/app:opacity-100 focus-visible:opacity-100',
                    )}
                    onClick={togglePin}
                />
            </Tooltip.Trigger>
            <Tooltip.Content side='top'>{pinned ? 'Unpin from the Dock' : 'Pin to the Dock'}</Tooltip.Content>
        </Tooltip.Root>
    )
}
