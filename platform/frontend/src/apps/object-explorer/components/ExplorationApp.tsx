import { Activity, useState } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import type { ObjectExplorer, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { App } from '@/AppKit'
import { ObjectExplorerSDK } from '@/SDKs/ObjectExplorerSDK/sdk'
import { useObjectSearch } from '@/SDKs/OntologySDK/ui/ObjectSearch/useObjectSearch'
import { FIRST_PAGE } from '@/SDKs/OntologySDK/queries'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { ResourceDetails } from '@/components/ResourceDetails'
import { AdvancedSearch } from './AdvancedSearch'
import { QuickSearch } from './QuickSearch'

const route = getRouteApi('/_shell/object-explorer/$rid')

const TABS = {
    quick:    'Quick Search',
    advanced: 'Advanced',
}

interface Props {
    rid: ObjectExplorer.Exploration.Rid
}



export function ExplorationApp({ rid }: Props) {

    const app         = App.useApp()
    const exploration = ObjectExplorerSDK.useStore(state => state.explorations[rid])

    const [sidebar, setSidebar] = useState(true)

    const search = route.useSearch()
    const { tab = 'quick', text = '', filters = [], sort, offset = 0 } = search

    const request: Ontology.Quicksearch.Request = {
        text,
        filters,
        sort,
        page: {
            ...FIRST_PAGE,
            offset,
        },
    }

    const { results, types, selected, selection } = useObjectSearch(request)

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={app.glyph} />
                    <App.Nav.Rows>
                        <ResourceBreadcrumbs rid={rid} />
                    </App.Nav.Rows>

                    <Tabs.Root value={tab} activationMode='manual' className='self-stretch'>
                        <Tabs.List
                            aria-label='Search mode'
                            variant='underline'
                            className='h-full! px-4 border-l border-border'
                        >
                            {Object.entries(TABS).map(([value, label]) => (
                                <Tabs.Trigger key={value} value={value} asChild>
                                    <Link
                                        to='.'
                                        search={{
                                            ...search,
                                            tab: value,
                                        }}
                                    >
                                        {label}
                                    </Link>
                                </Tabs.Trigger>
                            ))}
                        </Tabs.List>
                    </Tabs.Root>
                </App.Nav.Start>

                <App.Nav.End>
                    <Popover.Root>
                        <Popover.Trigger asChild>
                            <Button variant='minimal' icon='info-sign' aria-label='Exploration details' />
                        </Popover.Trigger>
                        <Popover.Content align='end' className='w-80 p-0'>
                            <ResourceDetails resource={exploration} />
                        </Popover.Content>
                    </Popover.Root>

                    <Button
                        variant='minimal'
                        icon='panel-stats'
                        aria-label={sidebar ? 'Hide sidebar' : 'Show sidebar'}
                        aria-pressed={sidebar}
                        onClick={() => setSidebar(open => !open)}
                    />
                </App.Nav.End>
            </App.Nav>

            <Activity mode={tab === 'quick' ? 'visible' : 'hidden'}>
                <QuickSearch
                    name={exploration.name}
                    request={request}
                    results={results}
                    types={types}
                    selection={selection}
                    sidebar={sidebar}
                />
            </Activity>

            <AdvancedSearch
                active={tab === 'advanced'}
                sidebar={sidebar}
                types={types.data}
                loading={results.isPending || types.isLoading}
                error={results.error ?? types.error}
                selected={selected}
            />
        </App.Overlay>
    )
}
