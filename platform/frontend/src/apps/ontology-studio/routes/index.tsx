import { useInfiniteQuery, useIsFetching } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Table } from '@quarry/standard-ui/foundations/table'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { Ontology } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { TypeIcon } from '@/SDKs/OntologySDK/ui/TypeIcon'
import { ErrorNotice } from '@/components/ErrorNotice'
import { NextPage } from '@/components/NextPage'
import { DateTime } from '@/components/DateTime'
import { BACKING_LABELS, KIND_LABELS } from '../constants'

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
            <Home.Header>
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

                    <div className='flex flex-col gap-3 px-6 py-5'>
                        {view === 'object-types' && <ObjectTypesView />}
                        {view === 'link-types' && <LinkTypesView />}
                        {view === 'action-types' && <ActionTypesView />}
                    </div>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

/** The object types as meta, a page at a time: the next page loads as the screen scrolls to the table's end. */
function ObjectTypesView() {
    const request = useInfiniteQuery(OntologySDK.query.objectTypeMetas(''))

    if (request.isPending)
        return <Spinner className='size-6' role='status' aria-label='Loading' />

    if (request.error)
        return <ErrorNotice error={request.error} />

    const objectTypes: Ontology.ObjectType.Meta[] = []

    for (const page of request.data.pages)
        objectTypes.push(...page.objectTypes)

    return (
        <>
            <ObjectTypesTable objectTypes={objectTypes} />
            <NextPage request={request} />
        </>
    )
}

/** The link types, and the object types they join as meta: only those, read once the link types are. */
function LinkTypesView() {
    const [, [linkTypesRequest]] = OntologySDK.useWith(() => null, query => [query.linkTypes])

    const rids = new Set<Ontology.ObjectType.Rid>()

    for (const linkType of linkTypesRequest.data ?? []) {
        rids.add(linkType.sides.a.objectTypeRid)
        rids.add(linkType.sides.b.objectTypeRid)
    }

    const [, [objectTypesRequest]] = OntologySDK.useWith(
        () => null,
        query => [{ ...query.objectTypeMetasByRid([...rids]), enabled: rids.size > 0 }],
    )

    if (linkTypesRequest.isPending || (rids.size > 0 && objectTypesRequest.isPending))
        return <Spinner className='size-6' role='status' aria-label='Loading' />

    if (linkTypesRequest.error ?? objectTypesRequest.error)
        return <ErrorNotice error={linkTypesRequest.error ?? objectTypesRequest.error} />

    return <LinkTypesTable linkTypes={linkTypesRequest.data} objectTypes={objectTypesRequest.data ?? {}} />
}

/** The action types, and the object types their effects write as meta: only those, read once the action types are. */
function ActionTypesView() {
    const [, [actionTypesRequest]] = OntologySDK.useWith(() => null, query => [query.actionTypes])

    const rids = new Set<Ontology.ObjectType.Rid>()

    for (const actionType of actionTypesRequest.data ?? [])
        for (const rid of Ontology.ActionType.getObjectTypeRids(actionType))
            rids.add(rid)

    const [, [objectTypesRequest]] = OntologySDK.useWith(
        () => null,
        query => [{ ...query.objectTypeMetasByRid([...rids]), enabled: rids.size > 0 }],
    )

    if (actionTypesRequest.isPending || (rids.size > 0 && objectTypesRequest.isPending))
        return <Spinner className='size-6' role='status' aria-label='Loading' />

    if (actionTypesRequest.error ?? objectTypesRequest.error)
        return <ErrorNotice error={actionTypesRequest.error ?? objectTypesRequest.error} />

    return <ActionTypesTable actionTypes={actionTypesRequest.data} objectTypes={objectTypesRequest.data ?? {}} />
}

interface ObjectTypesTableProps {
    objectTypes: Ontology.ObjectType.Meta[]
}

/** Object types: what they're called in apps and in code, how many properties they have, and when they last changed. */
function ObjectTypesTable({ objectTypes }: ObjectTypesTableProps) {
    if (objectTypes.length === 0)
        return <p className='text-sm text-muted-foreground'>No object types yet.</p>

    return (
        <Table.Root className='whitespace-nowrap'>
            <Table.Header>
                <Table.Row>
                    <Table.Head>Name</Table.Head>
                    <Table.Head>API name</Table.Head>
                    <Table.Head>Properties</Table.Head>
                    <Table.Head>Last updated</Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {objectTypes.map(objectType => (
                    <Table.Row key={objectType.rid}>
                        <Table.Cell>
                            <Link
                                to='/ontology-studio/object-types/$rid'
                                params={{ rid: objectType.rid }}
                                className='flex items-center gap-2 hover:underline'
                            >
                                <TypeIcon ui={objectType.ui} />
                                {objectType.name}
                            </Link>
                        </Table.Cell>
                        <Table.Cell className='text-muted-foreground'>{objectType.apiName}</Table.Cell>
                        <Table.Cell>{objectType.propertyCount}</Table.Cell>
                        <Table.Cell><DateTime value={objectType.updatedAt} /></Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
    )
}

interface LinkTypesTableProps {
    linkTypes:   Ontology.LinkType[]
    objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType.Meta>
}

/** Link types: the object types they join (which name them), what backs them, and when they last changed. */
function LinkTypesTable({ linkTypes, objectTypes }: LinkTypesTableProps) {
    if (linkTypes.length === 0)
        return <p className='text-sm text-muted-foreground'>No link types yet.</p>

    return (
        <Table.Root className='whitespace-nowrap'>
            <Table.Header>
                <Table.Row>
                    <Table.Head>Between</Table.Head>
                    <Table.Head>Backed by</Table.Head>
                    <Table.Head>Last updated</Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {linkTypes.map(linkType => (
                    <Table.Row key={linkType.rid}>
                        <Table.Cell>
                            <Link
                                to='/ontology-studio/link-types/$rid'
                                params={{ rid: linkType.rid }}
                                className='flex items-center gap-2 hover:underline'
                            >
                                <ObjectTypeName objectType={objectTypes[linkType.sides.a.objectTypeRid]} />
                                <span className='text-muted-foreground'>↔</span>
                                <ObjectTypeName objectType={objectTypes[linkType.sides.b.objectTypeRid]} />
                            </Link>
                        </Table.Cell>
                        <Table.Cell>{BACKING_LABELS[linkType.backing.kind]}</Table.Cell>
                        <Table.Cell><DateTime value={linkType.updatedAt} /></Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
    )
}

interface ActionTypesTableProps {
    actionTypes: Ontology.ActionType[]
    objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType.Meta>
}

/** Action types: the object types each writes and how, how many parameters its form has, and when it last changed. */
function ActionTypesTable({ actionTypes, objectTypes }: ActionTypesTableProps) {
    if (actionTypes.length === 0)
        return <p className='text-sm text-muted-foreground'>No action types yet.</p>

    return (
        <Table.Root className='whitespace-nowrap'>
            <Table.Header>
                <Table.Row>
                    <Table.Head>Name</Table.Head>
                    <Table.Head>API name</Table.Head>
                    <Table.Head>Object types</Table.Head>
                    <Table.Head>Action</Table.Head>
                    <Table.Head>Parameters</Table.Head>
                    <Table.Head>Last updated</Table.Head>
                    <Table.Head><span className='sr-only'>Actions</span></Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {actionTypes.map(actionType => (
                    <Table.Row key={actionType.rid}>
                        <Table.Cell>
                            <span className='flex items-center gap-2'>
                                <TypeIcon ui={actionType.ui} />
                                {actionType.name}
                            </span>
                        </Table.Cell>
                        <Table.Cell className='text-muted-foreground'>{actionType.apiName}</Table.Cell>
                        <Table.Cell>
                            <span className='flex items-center gap-3'>
                                {Ontology.ActionType.getObjectTypeRids(actionType).map(rid => (
                                    <ObjectTypeName key={rid} objectType={objectTypes[rid]} />
                                ))}
                            </span>
                        </Table.Cell>
                        <Table.Cell>{actionType.effects.map(effect => KIND_LABELS[effect.kind]).join(', ')}</Table.Cell>
                        <Table.Cell>{Object.keys(actionType.parameters).length}</Table.Cell>
                        <Table.Cell><DateTime value={actionType.updatedAt} /></Table.Cell>
                        <Table.Cell className='w-0'>
                            <ActionTypeMenu actionType={actionType} />
                        </Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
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
        <span className='flex items-center gap-1.5'>
            <TypeIcon ui={objectType.ui} />
            {objectType.name}
        </span>
    )
}
