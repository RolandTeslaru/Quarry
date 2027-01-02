import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { Ontology } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ActionTypeTable } from '../components/ActionTypeTable'
import { LinkTypeTable } from '../components/LinkTypeTable'
import { ObjectTypeTable } from '../components/ObjectTypeTable'
import { ObliqueView } from '../components/ObliqueView'

// Every ontology query's key starts with it: what Refresh reloads, and what its spinner watches.
const ONTOLOGY_KEY = ['ontology']

/** The home's tabs: Object types is the default; the others live in `?view=`. */
type HomeView = 'object-types' | 'link-types' | 'action-types'

interface OntologyStudioSearch {
    view?: Exclude<HomeView, 'object-types'>
}

/** What New creates, in the order you'd build an ontology: object types, then their links, then actions on them. */
const NEW_ITEMS: { icon: IconName; title: string; description: string; open: () => void }[] = [
    {
        icon:        'cube',
        title:       'Object type',
        description: 'The things a dataset’s rows describe.',
        open:        () => OntologySDK.dialogs.objectType.openCreate(),
    },
    {
        icon:        'link',
        title:       'Link type',
        description: 'How the objects of two object types relate.',
        open:        () => OntologySDK.dialogs.linkType.openCreate(),
    },
    {
        icon:        'take-action',
        title:       'Action type',
        description: 'A form that creates, edits or deletes objects.',
        open:        () => OntologySDK.dialogs.actionType.openCreate(),
    },
]

export const Route = createFileRoute('/_shell/ontology-studio/')({
    validateSearch: (search: Record<string, unknown>): OntologyStudioSearch => {
        if (search.view === 'link-types' || search.view === 'action-types')
            return { view: search.view }

        return {}
    },
    component: OntologyStudioHome,
})

/** Ontology Studio's home: every object type you can see, every link type, or every action type; each tab reads its own. */
function OntologyStudioHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'object-types'

    // Here, not in their tabs: their searches are in the toolbar.
    const objectTypes = DataListView.useList(Ontology.API.ObjectType.List.Request, { includeStatus: true })
    const actionTypes = DataListView.useList(Ontology.API.ActionType.List.Request, { includeObjectTypeMetas: true })

    const fetching = useIsFetching({ queryKey: ONTOLOGY_KEY }) > 0

    function openView(next: string) {
        if (next === 'link-types' || next === 'action-types')
            void navigate({ to: '/ontology-studio', search: { view: next } })
        else
            void navigate({ to: '/ontology-studio', search: {} })
    }

    function refresh() {
        void OntologySDK.invalidate({ queryKey: ONTOLOGY_KEY })
    }

    return (
        <Home.Root>
            <Home.Header artwork={<ObliqueView />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Ontology Studio home'>
                            <Tabs.Trigger value='object-types'>Object types</Tabs.Trigger>
                            <Tabs.Trigger value='link-types'>Link types</Tabs.Trigger>
                            <Tabs.Trigger value='action-types'>Action types</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={refresh}
                        />
                        <Home.Actions>
                            {view === 'object-types' && (
                                <DataListView.Search key={view} list={objectTypes} placeholder='Search object types…' className='w-56' />
                            )}
                            {view === 'action-types' && (
                                <DataListView.Search key={view} list={actionTypes} placeholder='Search action types…' className='w-56' />
                            )}
                            <DropdownMenu.Root>
                                <DropdownMenu.Trigger asChild>
                                    <Button intent='success' icon='plus' endIcon='caret-down'>New</Button>
                                </DropdownMenu.Trigger>
                                <DropdownMenu.Content align='end' className='w-72'>
                                    {NEW_ITEMS.map(item => (
                                        <DropdownMenu.Item key={item.title} variant='primary' onSelect={item.open} className='items-start py-1.5'>
                                            <Icon name={item.icon} filled className='mt-0.5' />
                                            <span className='flex min-w-0 flex-col gap-0.5'>
                                                {item.title}
                                                <span className='text-xs text-muted-foreground'>{item.description}</span>
                                            </span>
                                        </DropdownMenu.Item>
                                    ))}
                                </DropdownMenu.Content>
                            </DropdownMenu.Root>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'object-types' && <ObjectTypeTable list={objectTypes} />}
                        {view === 'link-types' && <LinkTypeTable />}
                        {view === 'action-types' && <ActionTypeTable list={actionTypes} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}
