import { createFileRoute, notFound } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Ontology } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { IndexationStatus } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { TypeIcon } from '@/SDKs/OntologySDK/ui/TypeIcon'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { useTask } from '@/hooks/useTask'
import { orNotFound } from '@/utils/loader'
import { ObjectTypeDatasources } from '../components/ObjectTypeDatasources'
import { ObjectTypeOverview } from '../components/ObjectTypeOverview'
import { ObjectTypeProperties } from '../components/ObjectTypeProperties'
import { StudioCrumb } from '../components/StudioCrumb'
import { TypeSidebar, TypeSidebarPage } from '../components/TypeSidebar'
import { OBJECT_TYPE_PAGES, type ObjectTypePage } from '../constants'
import { ontologyStudioApp } from '../definition'

// The sidebar's order.
const PAGE_IDS = Object.keys(OBJECT_TYPE_PAGES) as ObjectTypePage[]

interface ObjectTypeSearch {
    page?: Exclude<ObjectTypePage, 'overview'>
}

export const Route = createFileRoute('/_shell/ontology-studio/object-types/$rid')({
    validateSearch: (search: Record<string, unknown>): ObjectTypeSearch => {
        if (search.page === 'properties' || search.page === 'datasources')
            return { page: search.page }

        return {}
    },
    params: {
        parse: params => {
            const parsed = Ontology.ObjectType.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // One the user can't read is a 404: the route's not-found.
    loader: ({ params }) => orNotFound(OntologySDK.fetch(OntologySDK.query.objectType(params.rid))),
    component: ObjectTypeRoute,
})

/** An object type's page, Foundry's Ontology Manager style: its pages in the sidebar, the chosen one in the content. */
function ObjectTypeRoute() {
    const { rid } = Route.useParams()
    const page: ObjectTypePage = Route.useSearch().page ?? 'overview'

    const [, [objectTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(rid)],
    )

    // Read by the loader.
    const objectType = objectTypeRequest.data!

    const [indexation, withIndexation] = useTask()

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={ontologyStudioApp.glyph} />
                    <App.Nav.Rows>
                        <ResourceBreadcrumbs rid={rid} root={<StudioCrumb />} />
                    </App.Nav.Rows>
                </App.Nav.Start>
                <App.Nav.End>
                    {/* A Forge build of its pipeline; the action toasts how starting it went. */}
                    <Button
                        icon='anvil'
                        loading={indexation.pending}
                        onClick={withIndexation(() => OntologySDK.actions.objectType.startIndexation(objectType))}
                    >
                        Index
                    </Button>
                </App.Nav.End>
            </App.Nav>

            <App.LeftSidebar className='w-72'>
                <Sidebar objectType={objectType} page={page} />
            </App.LeftSidebar>

            {page === 'properties' ? (
                <ObjectTypeProperties key={rid} objectType={objectType} />
            ) : (
                <App.Content>
                    <div className='mx-auto flex w-full max-w-225 flex-col gap-5 px-6 pt-4 pb-6'>
                        {page === 'overview' && <ObjectTypeOverview objectType={objectType} />}
                        {page === 'datasources' && <ObjectTypeDatasources objectType={objectType} />}
                    </div>
                </App.Content>
            )}
        </App.Overlay>
    )
}

interface SidebarProps {
    objectType: Ontology.ObjectType
    page:       ObjectTypePage
}

/** Back to the object types, the object type itself, its pages, and when it last changed. */
function Sidebar({ objectType, page }: SidebarProps) {
    const header = (
        <div className='flex items-center gap-2.5'>
            <TypeIcon ui={objectType.ui} size={32} />
            <h2 className='min-w-0 flex-1 truncate type-label font-semibold'>{objectType.name}</h2>
            <IndexationStatus objectTypeRid={objectType.rid} />
        </div>
    )

    return (
        <TypeSidebar back={{ label: 'Object types' }} header={header} updatedAt={objectType.updatedAt}>
            {PAGE_IDS.map(id => (
                <TypeSidebarPage
                    key={id}
                    icon={OBJECT_TYPE_PAGES[id].icon}
                    label={OBJECT_TYPE_PAGES[id].label}
                    active={id === page}
                    page={id === 'overview' ? undefined : id}
                    count={id === 'properties' ? Object.keys(objectType.properties).length : undefined}
                />
            ))}
        </TypeSidebar>
    )
}
