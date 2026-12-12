import { useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { App } from '@/AppKit'
import { APPS } from './apps'

interface Props {
    /** The trigger, rendered as-is (the sidebar's "Launchpad" item). */
    children: ReactNode
}

/** The Launchpad: every registered app as a grid of tiles, each opening the app's home. */
export function Launchpad({ children }: Props) {
    const [open, setOpen] = useState(false)

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                {children}
            </Popover.Trigger>
            <Popover.Content side='right' align='start' sideOffset={12} className='w-80 p-3'>
                <h2 className='flex items-center gap-2 px-1 pb-2 text-sm font-semibold'>
                    <Icon name='rocket-slant' size={16} className='shrink-0' />
                    Launchpad
                </h2>

                <div className='grid grid-cols-3 gap-1'>
                    {APPS.map(app => (
                        <AppTile key={app.to} app={app} onOpen={() => setOpen(false)} />
                    ))}
                </div>
            </Popover.Content>
        </Popover.Root>
    )
}

const TILE_SIZE = 56
const MARK_SIZE = 36

/** How strong the tile's border is: its accent at this share, over the 15% of its tint. */
const BORDER_SHARE = '25%'

interface AppTileProps {
    app:    App.Definition
    onOpen: () => void
}

function AppTile({ app, onOpen }: AppTileProps) {
    return (
        <Link
            to={app.to}
            onClick={onOpen}
            className='flex flex-col items-center gap-2 rounded-md p-3 text-center text-xs text-foreground no-underline hover:bg-muted hover:text-foreground hover:no-underline'
        >
            {/* The app's tint, watered down to 60% of its tile, under the mark; a border in its accent around it. */}
            <span
                className='relative grid shrink-0 place-items-center overflow-hidden rounded-md border'
                style={{ width: TILE_SIZE, height: TILE_SIZE, borderColor: getBorderColour(app.glyph.tile) }}
            >
                <span aria-hidden className={cn('absolute inset-0 opacity-60', app.glyph.tile)} />
                <App.Glyph glyph={app.glyph} size={MARK_SIZE} bare className='relative' />
            </span>

            <span className='font-medium'>{app.label}</span>
        </Link>
    )
}



// The accent a tile's tint is made from (`bg-sky-500/15` → Tailwind's `--color-sky-500`), stronger. The variable is
// there because the tile's own class uses it.
function getBorderColour(tile: string): string | undefined {
    const accent = /^bg-([a-z]+-\d+)\//.exec(tile)?.[1]

    if (!accent)
        return undefined

    return `color-mix(in oklab, var(--color-${accent}) ${BORDER_SHARE}, transparent)`
}
