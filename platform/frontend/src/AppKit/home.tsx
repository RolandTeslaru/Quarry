import type { ComponentProps, ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Dither, ditherCtx } from '@quarry/standard-ui/components/Dither'
import { Card } from '@quarry/standard-ui/foundations/card'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Audit } from '@quarry/shared/domain'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ago } from '@/utils/format'
import { Glyph } from './glyph/Glyph'
import { SafeArea, useApp } from './layout'

// An app's home screen — its route without a rid (`/<app>`, routes/index.tsx),
// inside the app's App.Root. Like an iPad app's document browser: the app's
// tinted dither fills a full-width header; its name sits over it beside its
// logo. The sections sit inside a shared Card below. The whole screen scrolls: the banner
// scrolls away, the Card's toolbar sticks to the top.
//
//   <Home.Root>
//       <Home.Header>
//           <Home.Logo />
//           <Home.PreTitle />
//           <Home.Title />
//           <Home.TitleDescription />
//       </Home.Header>
//       <Home.Content>
//           <Home.Toolbar>…</Home.Toolbar>
//           <Home.Section actions={…} title='All datasets'>…</Home.Section>
//       </Home.Content>
//   </Home.Root>
//
// Logo, Title and TitleDescription show the app's own (App.useApp) unless given children.

/** The whole home screen, filling the app: its one scroller, banner included. */
function Root({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-home'
            className={cn('surface-content flex h-full min-h-0 flex-col overflow-y-auto', className)}
            {...props}
        />
    )
}

/** A full-width dither banner, with the app's identity aligned to the content below. */
function Header({ className, children, ...props }: ComponentProps<'header'>) {
    const app = useApp()
    const look = app.home

    return (
        <header
            data-slot='app-home-header'
            className={cn(
                'relative isolate h-72 w-full shrink-0 overflow-hidden border-b bg-(--surface-panel) dark:bg-black',
                className,
            )}
            {...props}
        >
            {look && (
                <div
                    aria-hidden
                    className='pointer-events-none absolute inset-0 -z-10'
                    style={{ maskImage: 'linear-gradient(to right, transparent, black)' }}
                >
                    {/* One WebGL context for every home: only one is on screen; it moves with the page. */}
                    <Dither
                        ctx={ditherCtx}
                        waveColorVar={look.tint}
                        bgColorVar='--backdrop'
                        waveSpeed={look.wave?.speed}
                        waveFrequency={look.wave?.frequency}
                        waveAmplitude={look.wave?.amplitude}
                        colorNum={look.wave?.steps ?? 5.5}
                        enableMouseInteraction={false}
                    />
                </div>
            )}

            {/* The dither reaches under the shell's sidebar; the app's identity stays clear of it. */}
            <SafeArea className='relative h-full'>
                <div
                    className={`mx-auto grid h-full w-full max-w-4xl grid-cols-[auto_minmax(0,1fr)]
                    content-center items-center gap-x-6 gap-y-1 px-6 py-6
                    [grid-template-areas:'logo_pretitle'_'logo_title'_'logo_description']`}
                >
                    {children}
                </div>
            </SafeArea>
        </header>
    )
}

interface LogoProps {
    /** Defaults to the app's glyph. */
    children?: ReactNode
}

/** The app's glyph, moderately big, beside the title. */
function Logo({ children }: LogoProps) {
    const app = useApp()

    return (
        <div data-slot='app-home-logo' className='[grid-area:logo] self-center'>
            {children ?? <Glyph glyph={app.glyph} size={72} bare />}
        </div>
    )
}

/** A small line above the name: "Welcome to" unless given children. */
function PreTitle({ className, children, ...props }: ComponentProps<'p'>) {
    return (
        <p
            data-slot='app-home-pre-title'
            className={cn('self-end text-lg font-medium text-muted-foreground [grid-area:pretitle]', className)}
            {...props}
        >
            {children ?? 'Welcome to'}
        </p>
    )
}

/** The app's name, large. */
function Title({ className, children, ...props }: ComponentProps<'h1'>) {
    const app = useApp()

    return (
        <h1
            data-slot='app-home-title'
            className={cn('self-end type-hero [grid-area:title]', className)}
            {...props}
        >
            {children ?? app.label}
        </h1>
    )
}

/** What the app is for, under its name. */
function TitleDescription({ className, children, ...props }: ComponentProps<'p'>) {
    const app = useApp()

    return (
        <p
            data-slot='app-home-title-description'
            className={cn('max-w-2xl self-start text-base text-muted-foreground [grid-area:description]', className)}
            {...props}
        >
            {children ?? app.description}
        </p>
    )
}

/** The app's main actions ("New dataset"), at the right of a section's title row or the toolbar. */
function Actions({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-home-actions'
            className={cn('ml-auto flex shrink-0 items-center gap-2', className)}
            {...props}
        />
    )
}

// A table's header row sticks as the screen scrolls: under the toolbar when there is one, at the top otherwise. Its
// container stops scrolling sideways (a scroller of its own would hold the header), and the header draws its rule
// as a shadow: a collapsed table's borders stay behind when its header sticks.
const STICKY_TABLE_HEADER = `
    [&_[data-slot=table-container]]:overflow-visible
    [&_[data-slot=table-header]]:sticky [&_[data-slot=table-header]]:top-0 [&_[data-slot=table-header]]:z-[5]
    has-[[data-slot=app-home-toolbar]]:[&_[data-slot=table-header]]:top-12
    [&_[data-slot=table-header]]:surface [&_[data-slot=table-header]]:shadow-[inset_0_-1px_0_var(--border)]
    [&_[data-slot=table-header]_tr]:border-b-0`

/** The main content below the banner, inside a Card as tall as what it holds: the screen scrolls, not the Card. */
function Content({ className, children, ...props }: ComponentProps<'main'>) {
    return (
        <SafeArea className='flex flex-1 flex-col'>
            <main
                data-slot='app-home-content'
                className={cn(
                    'mx-auto flex w-full max-w-4xl flex-1 flex-col px-6 py-6',
                    className,
                )}
                {...props}
            >
                {/* Clipped, not hidden: a hidden overflow would be a scroller of its own, and the toolbar would stick to it. */}
                <Card.Root className={cn('surface-panel gap-0 overflow-clip py-0', STICKY_TABLE_HEADER)}>
                    {children}
                </Card.Root>
            </main>
        </SafeArea>
    )
}

// Tabs in the toolbar run its full height and 1px past it, so their underline lies on the toolbar's bottom border
// instead of floating above it.
const TOOLBAR_TABS = '[&>[data-slot=tabs-list]]:-mb-px [&>[data-slot=tabs-list]]:self-stretch'

/** A bar across the top of the panel — tabs, a search — that sticks to the top of the screen as it scrolls. Its height is fixed: tables' header rows stick right under it. */
function Toolbar({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-home-toolbar'
            className={cn('surface-panel sticky top-0 z-10 flex h-12 shrink-0 items-center gap-3 border-b px-6', TOOLBAR_TABS, className)}
            {...props}
        />
    )
}

interface SectionProps extends Omit<ComponentProps<'section'>, 'title'> {
    title: ReactNode
    /** A note beside the title: "12 you can see". */
    meta?:    ReactNode
    /** The section's actions — the home's main ones on its first section — at the right of its title row. */
    actions?: ReactNode
}

/** One block of the panel: a titled list or table — "Recently opened", "All datasets". */
function Section({ title, meta, actions, className, children, ...props }: SectionProps) {
    return (
        <section data-slot='app-home-section' className={cn('px-6 py-5', className)} {...props}>
            <div className='mb-3 flex min-h-8 items-center gap-2'>
                <h2 className='type-section-title'>{title}</h2>
                {meta && <span className='type-secondary'>{meta}</span>}
                {actions && <Actions>{actions}</Actions>}
            </div>
            {children}
        </section>
    )
}

const RECENT_SKELETONS = [0, 1, 2]

/**
 * What the user opened recently in this app, newest first — from their audit
 * `open` events, only what they can still see. Usually in a section:
 *
 *   <Home.Section title='Recently opened'><Home.Recents /></Home.Section>
 */
function Recents({ className }: { className?: string }) {
    const app = useApp()

    const [, [recentsRequest]] = AuditSDK.useWith(
        () => null,
        query => [query.recents(app.id)],
    )

    const recents = recentsRequest.data?.recents ?? []

    return (
        <div data-slot='app-home-recents' className={cn('flex flex-col', className)}>
            <ErrorNotice error={recentsRequest.error} />

            {recentsRequest.isPending && RECENT_SKELETONS.map(row => <Skeleton key={row} className='my-1 h-10 rounded-lg' />)}

            {recentsRequest.isSuccess && recents.length === 0 && (
                <p className='text-sm text-muted-foreground'>Nothing opened yet. What you open in {app.label} shows up here.</p>
            )}

            {recents.map(recent => <RecentRow key={recent.resource.rid} recent={recent} />)}
        </div>
    )
}

function RecentRow({ recent }: { recent: Audit.AccessEvent.Recent }) {
    const { resource } = recent
    const app          = useApp()
    const open         = app.opens[resource.type]
    const destination  = open ? open(resource.rid) : resourceRoute(resource.type, resource.rid)

    return (
        <Link
            {...destination}
            className='-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted/60'
        >
            <ResourceIcon type={resource.type} size='sm' />
            <span className='min-w-0 truncate font-medium text-foreground'>{resource.name}</span>
            {recent.parentName && <span className='min-w-0 truncate text-xs text-muted-foreground'>{recent.parentName}</span>}
            <span className='ml-auto shrink-0 text-xs text-muted-foreground'>{ago(recent.openedAt)}</span>
        </Link>
    )
}

export const Home = {
    Root,
    Header,
    Logo,
    PreTitle,
    Title,
    TitleDescription,
    Actions,
    Content,
    Toolbar,
    Section,
    Recents,
}
