import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { Ontology } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { InitializationStatus } from '@/SDKs/OntologySDK/ui/InitializationStatus'
import { ActionTypeIcon, ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { KIND_LABELS } from '../constants'
import { ObjectTypeFilter } from '../components/ObjectTypeFilter'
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
    const objectTypes = DataListView.useList(Ontology.API.ObjectType.List.Request)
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
                                            <Icon name={item.icon} className='mt-0.5' />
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
                        {view === 'object-types' && <ObjectTypesView list={objectTypes} />}
                        {view === 'link-types' && <LinkTypesView />}
                        {view === 'action-types' && <ActionTypesView list={actionTypes} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

const OBJECT_TYPE_COLUMNS: DataListView.Column<Ontology.API.ObjectType.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'API name', sort: 'apiName', className: 'w-36' },
    { label: 'Properties', className: 'w-24' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-44' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface ObjectTypesViewProps {
    list: DataListView.List<Ontology.API.ObjectType.List.Request>
}

/** Object types: what they're called in apps and in code, how many properties they have, and when they last changed. */
function ObjectTypesView({ list }: ObjectTypesViewProps) {
    const navigate = useNavigate()

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='Object types'
                items={request.data?.objectTypes}
                columns={OBJECT_TYPE_COLUMNS}
                empty='No object types yet.'
            >
                {objectType => (
                    <ListView.Row
                        key={objectType.rid}
                        onClick={() => void navigate({ to: '/ontology-studio/object-types/$rid', params: { rid: objectType.rid } })}
                    >
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ObjectTypeIcon ui={objectType.ui} />
                                <span className='truncate'>{objectType.name}</span>
                                <InitializationStatus status={objectType.initialization} />
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{objectType.apiName}</ListView.Cell>
                        <ListView.Cell secondary>{objectType.propertyCount}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={objectType.updatedAt} /></ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <ObjectTypeMenu objectType={objectType} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

const LINK_TYPE_COLUMNS: DataListView.Column<Ontology.API.LinkType.List.Request>[] = [
    { label: 'From' },
    { label: 'Link', sort: 'displayName', className: 'w-36' },
    { label: 'To', className: 'w-59' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-32' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

/** Link types, read as a sentence: Company, Owns, Vessel. Two object types can be linked in several ways. */
function LinkTypesView() {
    const navigate = useNavigate()
    const list     = DataListView.useList(Ontology.API.LinkType.List.Request, { includeObjectTypeMetas: true })

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.linkType.list(list.params)],
    )

    const objectTypes = request.data?.objectTypes ?? {}

    const { match } = list.params

    let from: Ontology.ObjectType.Rid[] = []
    let to:   Ontology.ObjectType.Rid[] = []

    let emptyText = 'No link types yet.'

    if (match && match.type === 'directional') {
        from      = match.fromObjectTypeRids ?? []
        to        = match.toObjectTypeRids ?? []
        emptyText = 'No link types between these object types.'
    }

    // An end without object types isn't filtered.
    function handleEndsChange(from: Ontology.ObjectType.Rid[], to: Ontology.ObjectType.Rid[]) {

        if (!from.length && !to.length)
            return list.set({ match: undefined })

        const ends: Ontology.API.LinkType.List.Match = {
            type:      'directional',
            direction: 'forward',
        }

        if (from.length)
            ends.fromObjectTypeRids = from

        if (to.length)
            ends.toObjectTypeRids = to

        list.set({ match: ends })
    }

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Toolbar>
                <ObjectTypeFilter
                    label='From'
                    value={from}
                    onChange={rids => handleEndsChange(rids, to)}
                />
                <ObjectTypeFilter
                    label='To'
                    value={to}
                    onChange={rids => handleEndsChange(from, rids)}
                />
            </DataListView.Toolbar>

            <DataListView.Table
                onCard
                aria-label='Link types'
                items={request.data?.linkTypes}
                columns={LINK_TYPE_COLUMNS}
                empty={emptyText}
            >
                {linkType => (
                    <ListView.Row
                        key={linkType.rid}
                        onClick={() => void navigate({ to: '/ontology-studio/link-types/$rid', params: { rid: linkType.rid } })}
                    >
                        <ListView.Cell>
                            <ObjectTypeName objectType={objectTypes[linkType.sides.from.objectTypeRid]} />
                        </ListView.Cell>
                        <ListView.Cell secondary>{linkType.sides.from.displayName}</ListView.Cell>
                        <ListView.Cell>
                            <ObjectTypeName objectType={objectTypes[linkType.sides.to.objectTypeRid]} />
                        </ListView.Cell>
                        <ListView.Cell secondary><DateTime relative value={linkType.updatedAt} /></ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <LinkTypeMenu linkType={linkType} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

const ACTION_TYPE_COLUMNS: DataListView.Column<Ontology.API.ActionType.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Object types', className: 'w-36' },
    { label: 'Action', className: 'w-28' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-44' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface ActionTypesViewProps {
    list: DataListView.List<Ontology.API.ActionType.List.Request>
}

/** Action types: the object types each writes and how, and when it last changed. */
function ActionTypesView({ list }: ActionTypesViewProps) {
    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.actionType.list(list.params)],
    )

    const objectTypes = request.data?.objectTypes ?? {}

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='Action types'
                items={request.data?.actionTypes}
                columns={ACTION_TYPE_COLUMNS}
                empty='No action types yet.'
            >
                {actionType => (
                    <ListView.Row key={actionType.rid}>
                        <ListView.Cell>
                            <span className='flex items-center gap-2'>
                                <ActionTypeIcon ui={actionType.ui} />
                                {actionType.name}
                            </span>
                        </ListView.Cell>
                        <ListView.Cell>
                            <span className='flex items-center gap-3'>
                                {Ontology.ActionType.getObjectTypeRids(actionType).map(rid => (
                                    <ObjectTypeName key={rid} objectType={objectTypes[rid]} />
                                ))}
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{actionType.effects.map(effect => KIND_LABELS[effect.kind]).join(', ')}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={actionType.updatedAt} /></ListView.Cell>
                        <ListView.Cell>
                            <ActionTypeMenu actionType={actionType} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

interface ObjectTypeMenuProps {
    objectType: Ontology.ObjectType.Meta
}

/** What a row offers: opening it, and trashing it. */
function ObjectTypeMenu({ objectType }: ObjectTypeMenuProps) {
    const navigate = useNavigate()

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${objectType.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item
                    onSelect={() => void navigate({ to: '/ontology-studio/object-types/$rid', params: { rid: objectType.rid } })}
                >
                    <Icon name='document-open' />
                    Open
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={() => OntologySDK.dialogs.objectType.openTrash(objectType)}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}

interface LinkTypeMenuProps {
    linkType: Ontology.LinkType
}

/** What a row offers: opening it, and trashing it. */
function LinkTypeMenu({ linkType }: LinkTypeMenuProps) {
    const navigate = useNavigate()

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${linkType.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item
                    onSelect={() => void navigate({ to: '/ontology-studio/link-types/$rid', params: { rid: linkType.rid } })}
                >
                    <Icon name='document-open' />
                    Open
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={() => OntologySDK.dialogs.linkType.openTrash(linkType)}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}

interface ActionTypeMenuProps {
    actionType: Ontology.ActionType
}

/** What a row offers: executing it, and trashing it. */
function ActionTypeMenu({ actionType }: ActionTypeMenuProps) {
    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${actionType.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item onSelect={() => OntologySDK.dialogs.actionType.openExecute(actionType)}>
                    <Icon name='take-action' />
                    Execute…
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={() => OntologySDK.dialogs.actionType.openTrash(actionType)}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}

interface ObjectTypeNameProps {
    objectType: Ontology.ObjectType.Meta | undefined
}

/** An object type by its icon and name, or a placeholder for one the user can't see. */
function ObjectTypeName({ objectType }: ObjectTypeNameProps) {
    if (!objectType)
        return <span className='text-muted-foreground'>Hidden object type</span>

    return (
        <span className='flex min-w-0 items-center gap-1.5'>
            <ObjectTypeIcon ui={objectType.ui} />
            <span className='truncate'>{objectType.name}</span>
        </span>
    )
}
