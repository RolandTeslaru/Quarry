import { createFileRoute, notFound } from '@tanstack/react-router'
import { Ontology } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { orNotFound } from '@/utils/loader'
import { LinkTypeDatasources } from '../components/LinkTypeDatasources'
import { LinkTypeOverview } from '../components/LinkTypeOverview'
import { StudioCrumb } from '../components/StudioCrumb'
import { TypeSidebar, TypeSidebarPage } from '../components/TypeSidebar'
import { LINK_TYPE_PAGES, type LinkTypePage } from '../constants'
import { ontologyStudioApp } from '../definition'

// The sidebar's order.
const PAGE_IDS = Object.keys(LINK_TYPE_PAGES)

interface LinkTypeSearch {
    page?: Exclude<LinkTypePage, 'overview'>
}

export const Route = createFileRoute('/_shell/ontology-studio/link-types/$rid')({
    validateSearch: (search: Record<string, unknown>): LinkTypeSearch => {
        if (search.page === 'datasources')
            return { page: search.page }

        return {}
    },
    params: {
        parse: params => {
            const parsed = Ontology.LinkType.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // The link type, then the object types it names, so every part draws at once. One the user can't read stays out.
    loader: async ({ params }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        const linkType = await orNotFound(OntologySDK.fetch(OntologySDK.query.linkType.get(params.rid)))
        const rids = Ontology.LinkType.getObjectTypeRids(linkType)

        await Promise.allSettled(rids.map(rid => OntologySDK.fetch(OntologySDK.query.objectType.get(rid))))
    },
    component: LinkTypeRoute,
})

/** A link type's page: its pages in the sidebar, the chosen one in the content. */
function LinkTypeRoute() {
    const { rid } = Route.useParams()
    const page: LinkTypePage = Route.useSearch().page ?? 'overview'

    const [, [linkTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.linkType.get(rid)],
    )

    // Read by the loader.
    const linkType = linkTypeRequest.data!

    const rids = Ontology.LinkType.getObjectTypeRids(linkType)

    const [, objectTypeRequests] = OntologySDK.useWith(
        () => null,
        query => rids.map(objectTypeRid => query.objectType.get(objectTypeRid)),
    )

    // Read by the loader too: one missing is one the user can't read.
    const objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType> = {}

    for (const request of objectTypeRequests) {
        if (request.data)
            objectTypes[request.data.rid] = request.data
    }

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
                <Sidebar linkType={linkType} objectTypes={objectTypes} page={page} />
            </App.LeftSidebar>

            <App.Content>
                <div className='mx-auto flex w-full max-w-225 flex-col gap-5 px-6 pt-4 pb-6'>
                    {page === 'overview' && <LinkTypeOverview linkType={linkType} objectTypes={objectTypes} />}
                    {page === 'datasources' && <LinkTypeDatasources linkType={linkType} objectTypes={objectTypes} />}
                </div>
            </App.Content>
        </App.Overlay>
    )
}

interface SidebarProps {
    linkType:    Ontology.LinkType
    objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType>
    page:        LinkTypePage
}

/** Back to the link types, the object types it joins, its pages, and when it last changed. */
function Sidebar({ linkType, objectTypes, page }: SidebarProps) {
    const header = (
        <ul className='flex flex-col gap-1.5'>
            {Ontology.LinkType.SideKey.options.map(side => (
                <SidebarEnd key={side} linkType={linkType} side={side} objectTypes={objectTypes} />
            ))}
        </ul>
    )

    return (
        <TypeSidebar back={{ label: 'Link types', view: 'link-types' }} header={header} updatedAt={linkType.updatedAt}>
            {PAGE_IDS.map(id => (
                <TypeSidebarPage
                    key={id}
                    icon={LINK_TYPE_PAGES[id].icon}
                    label={LINK_TYPE_PAGES[id].label}
                    active={id === page}
                    page={id === 'overview' ? undefined : id}
                />
            ))}
        </TypeSidebar>
    )
}

interface SidebarEndProps {
    linkType:    Ontology.LinkType
    side:        Ontology.LinkType.SideKey
    objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType>
}

/** One end of the link: its object type. */
function SidebarEnd({ linkType, side, objectTypes }: SidebarEndProps) {
    const objectType = objectTypes[linkType.sides[side].objectTypeRid]

    if (!objectType)
        return <li className='type-label text-muted-foreground'>Hidden object type</li>

    return (
        <li className='flex min-w-0 items-center gap-2 type-label font-semibold'>
            <ObjectTypeIcon ui={objectType.ui} />
            <span className='truncate'>{objectType.name}</span>
        </li>
    )
}
