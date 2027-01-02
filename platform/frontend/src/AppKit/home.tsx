import type { ComponentProps, ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Card } from '@quarry/standard-ui/foundations/card'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Audit, type Library } from '@quarry/shared/domain'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { ResourceMenu } from '@/SDKs/LibrarySDK/ui/ResourceMenu'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { Banner } from './Banner'
import { Glyph } from './glyph/Glyph'
import { SafeArea, useApp } from './layout'

// An app's home screen — its route without a rid (`/<app>`, routes/index.tsx),
// inside the app's App.Root. Like an iPad app's document browser: the app's
// title and logo align with the Card below. The whole screen scrolls: the
// banner scrolls away, the Card's toolbar sticks to the top.
//
//   <Home.Root>
//       <Home.Header artwork={<CardCatalogue />}>
//           <Home.Logo />
//           <Home.PreTitle />
//           <Home.Title />
//           <Home.TitleDescription />
//       </Home.Header>
//       <Home.Content>
//           <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
//               <Home.Toolbar>
//                   <Tabs.List>Recent, All datasets</Tabs.List>
//                   <Button icon='refresh' />
//                   <Home.Actions>
//                       <DataListView.Search list={…} className='w-56' />
//                       <Button intent='success' icon='plus'>New dataset</Button>
//                   </Home.Actions>
//               </Home.Toolbar>
//               <Home.Body>…</Home.Body>
//           </Tabs.Root>
//       </Home.Content>
//   </Home.Root>
//
// One list per tab, never two stacked: Recent first, then all of them. The search, in the toolbar beside New, is over
// all of them: typing in it opens their tab, and going back to Recent clears it. A list's filters stay above it, in
// the Body. An app with one list has its title in place of the tabs.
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



interface HeaderProps extends ComponentProps<'header'> {
    artwork?: ReactNode
}



function Header({ artwork, className, children, ...props }: HeaderProps) {
    return (
        <header
            data-slot='app-home-header'
            className={cn('relative isolate h-72 w-full shrink-0 overflow-hidden border-b', className)}
            {...props}
        >
            <SafeArea className='relative @container h-full'>
                {artwork ?? <Banner grid='dots' />}

                <div
                    className={cn(
                        `mx-auto grid h-full w-full max-w-4xl grid-cols-[auto_minmax(0,1fr)]
                        content-center items-center gap-x-6 px-6 py-6
                        [grid-template-areas:'logo_pretitle'_'logo_title'_'logo_description']`,
                        artwork && '@[42rem]:pr-[clamp(1.5rem,28rem_-_10cqw,40cqw)]',
                        `@max-[34rem]:gap-x-3 @max-[34rem]:px-4
                        @max-[34rem]:[grid-template-areas:'logo_pretitle'_'logo_title'_'description_description']`,
                    )}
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
        <div data-slot='app-home-logo' className='[grid-area:logo] self-center @max-[34rem]:[&_svg]:size-12!'>
            {children ?? <Glyph glyph={app.glyph} size={72} bare />}
        </div>
    )
}

/** A small line above the name: "Welcome to" unless given children. */
function PreTitle({ className, children, ...props }: ComponentProps<'p'>) {
    return (
        <p
            data-slot='app-home-pre-title'
            className={cn('mb-1 self-end text-lg font-medium text-muted-foreground [grid-area:pretitle]', className)}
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
            className={cn(
                'self-end type-hero [grid-area:title] text-[clamp(2rem,4.65cqw,3rem)] @max-[34rem]:text-[min(8.5cqw,2rem)]',
                className,
            )}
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
            className={cn(
                'mt-3 max-w-sm self-start type-body text-balance text-muted-foreground [grid-area:description]',
                className,
            )}
            {...props}
        >
            {children ?? app.description}
        </p>
    )
}

/** The app's main actions ("New dataset") and its search, at the right of the toolbar. */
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

// Lists run to the card's edges, over the 24px the Body pads: their rows, and the rule over their pages. The first
// column still starts under the toolbar's tabs.
const EDGE_TO_EDGE_LISTS = `
    [&_[data-slot=table-container]]:-mx-6 [&_[data-slot=table-container]]:w-auto
    [&_[data-slot=pagination]]:-mx-6
    [&_tr>:first-child]:pl-6 [&_td]:rounded-none!`

/** The main content below the banner, inside a Card as tall as what it holds, but never a sliver: the screen scrolls, not the Card. */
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
                <Card.Root className={cn('surface-panel min-h-96 gap-0 overflow-clip py-0', STICKY_TABLE_HEADER, EDGE_TO_EDGE_LISTS)}>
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

/** What the toolbar's open tab shows: a list. With nothing above it, the list starts right under the toolbar. */
function Body({ className, ...props }: ComponentProps<'div'>) {
    return (
        <div
            data-slot='app-home-body'
            className={cn(
                'flex flex-col gap-3 px-6 py-5',
                'has-[[data-slot=data-list]>[data-slot=table-container]:first-child]:pt-0',
                className,
            )}
            {...props}
        />
    )
}

const RECENT_COLUMNS: DataListView.Column<Audit.API.AccessEvent.Recents.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Location', className: 'w-72' },
    { label: 'Opened', sort: 'openedAt', direction: 'desc', className: 'w-32' },
]

const MENU_COLUMN: DataListView.Column<Audit.API.AccessEvent.Recents.Request> = { label: 'Actions', hidden: true, className: 'w-14' }

interface RecentsProps extends Pick<ComponentProps<typeof ListView.Root>, 'onCard'> {
    className?: string
    /** Its list, when it has a search in the home's toolbar. */
    list?:      DataListView.List<Audit.API.AccessEvent.Recents.Request>
    /** A search above it. */
    search?:    boolean
    /** The "…" at the end of a row. */
    showMenu?:  boolean
}

/**
 * What the user opened recently in this app, newest first — from their audit
 * `open` events, only what they can still see. Usually a home's first tab:
 *
 *   <Home.Body><Home.Recents /></Home.Body>
 */
function Recents({ className, list: given, search = false, onCard = true, showMenu = true }: RecentsProps) {
    const app      = useApp()
    const navigate = useNavigate()

    const own  = DataListView.useList(Audit.API.AccessEvent.Recents.Request, { application: app.id })
    const list = given ?? own

    const [, [request]] = AuditSDK.useWith(
        () => null,
        query => [query.accessEvent.recents(list.params)],
    )

    let columns = RECENT_COLUMNS

    if (showMenu)
        columns = [...RECENT_COLUMNS, MENU_COLUMN]

    function open({ type, rid }: Library.Resource.Base) {
        const opens = app.opens[type]

        void navigate(opens ? opens(rid) : resourceRoute(type, rid))
    }

    return (
        <div data-slot='app-home-recents' className={className}>
            <DataListView.Root list={list} request={request}>
                {search && (
                    <DataListView.Toolbar>
                        <DataListView.Search placeholder='Search recently opened…' />
                    </DataListView.Toolbar>
                )}

                <DataListView.Table
                    onCard={onCard}
                    aria-label='Recently opened'
                    request={request}
                    columns={columns}
                    empty={`Nothing opened yet. What you open in ${app.label} shows up here.`}
                >
                    {({ resource, parentName, openedAt }) => (
                        <ListView.Row key={resource.rid} onClick={() => open(resource)}>
                            <ListView.Cell>
                                <span className='flex min-w-0 items-center gap-2'>
                                    <ResourceIcon type={resource.type} size='sm' />
                                    <span className='truncate'>{resource.name}</span>
                                </span>
                            </ListView.Cell>
                            <ListView.Cell secondary>{parentName}</ListView.Cell>
                            <ListView.Cell secondary><DateTime relative value={openedAt} /></ListView.Cell>
                            {/* The menu's clicks reach the row through its portal: they stop here. */}
                            {showMenu && (
                                <ListView.Cell onClick={event => event.stopPropagation()}>
                                    <ResourceMenu.RowMenu resource={resource} onOpen={() => open(resource)} />
                                </ListView.Cell>
                            )}
                        </ListView.Row>
                    )}
                </DataListView.Table>

                <DataListView.Pagination />
            </DataListView.Root>
        </div>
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
    Body,
    Recents,
}
