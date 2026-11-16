import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Ontology } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { TypeIcon } from '@/SDKs/OntologySDK/ui/TypeIcon'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { ago, dateTime } from '@/utils/format'
import { orNotFound } from '@/utils/loader'
import { ObjectTypeDatasources } from '../components/ObjectTypeDatasources'
import { ObjectTypeOverview } from '../components/ObjectTypeOverview'
import { ObjectTypeProperties } from '../components/ObjectTypeProperties'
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

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={ontologyStudioApp.glyph} />
                    <App.Nav.Rows>
                        <ResourceBreadcrumbs rid={rid} root={<StudioCrumb />} />
                    </App.Nav.Rows>
                </App.Nav.Start>
            </App.Nav>

            <App.LeftSidebar className='w-72'>
                <Sidebar objectType={objectType} page={page} />
            </App.LeftSidebar>

            <App.Content>
                <div className='mx-auto flex w-full max-w-225 flex-col gap-5 px-6 pb-6'>
                    {page === 'overview' && <ObjectTypeOverview objectType={objectType} />}
                    {page === 'properties' && <ObjectTypeProperties objectType={objectType} />}
                    {page === 'datasources' && <ObjectTypeDatasources objectType={objectType} />}
                </div>
            </App.Content>
        </App.Overlay>
    )
}

/** The breadcrumbs' first crumb: back to the studio's home. */
function StudioCrumb() {
    return (
        <Breadcrumb.Link asChild>
            <Link to='/ontology-studio'>Ontology Studio</Link>
        </Breadcrumb.Link>
    )
}

interface SidebarProps {
    objectType: Ontology.ObjectType
    page:       ObjectTypePage
}

/** Back to the object types, the object type itself, its pages, and when it last changed. */
function Sidebar({ objectType, page }: SidebarProps) {
    const propertyCount = Object.keys(objectType.properties).length

    return (
        <div className='flex min-h-full flex-col'>
            <Link to='/ontology-studio' className='flex items-center gap-1.5 px-3 pt-3 pb-2 type-secondary hover:text-foreground'>
                <Icon name='arrow-left' size={12} />
                Object types
            </Link>

            <div className='flex items-center gap-2.5 px-3 pb-3'>
                <TypeIcon ui={objectType.ui} size={32} />
                <div className='flex min-w-0 flex-col'>
                    <h2 className='truncate type-label font-semibold'>{objectType.name}</h2>
                    <span className='type-secondary'>Object type</span>
                </div>
            </div>

            <nav aria-label='Object type pages' className='flex flex-col gap-0.5 border-t p-2'>
                {PAGE_IDS.map(id => (
                    <Link
                        key={id}
                        to='.'
                        search={id === 'overview' ? {} : { page: id }}
                        aria-current={id === page ? 'page' : undefined}
                        className={cn(
                            'flex h-8 items-center gap-2 rounded-sm px-2 type-label hover:bg-muted',
                            id === page && 'bg-primary/10 font-medium text-primary hover:bg-primary/10',
                        )}
                    >
                        <Icon name={OBJECT_TYPE_PAGES[id].icon} size={14} className={id === page ? 'text-primary' : 'text-muted-foreground'} />
                        <span className='flex-1'>{OBJECT_TYPE_PAGES[id].label}</span>
                        {id === 'properties' && <span className='type-secondary'>{propertyCount}</span>}
                    </Link>
                ))}
            </nav>

            <p className='mt-auto border-t px-3 py-2.5 type-secondary' title={dateTime(objectType.updatedAt)}>
                Last edited {ago(objectType.updatedAt)}
            </p>
        </div>
    )
}
