import { Link } from '@tanstack/react-router'
import { Fragment } from 'react'
import { Card } from '@quarry/standard-ui/foundations/card'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Table } from '@quarry/standard-ui/foundations/table'
import { Ontology } from '@quarry/shared/domain'
import { CatalogSDK } from '@/SDKs/CatalogSDK/sdk'
import { IdentitySDK } from '@/SDKs/IdentitySDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'
import { TypeIcon } from '@/SDKs/OntologySDK/ui/TypeIcon'
import { Copyable } from '@/components/Copyable'
import { Detail, Details } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ago, dateTime, number } from '@/utils/format'
import { BACKING_LABELS, KIND_LABELS } from '../constants'
import { ObjectTypeCard, ObjectTypeCardSkeleton, PropertyRoles } from './ObjectTypeCard'

// Rows the metadata skeleton draws per column.
const METADATA_SKELETON_ROWS = [0, 1, 2, 3]

interface Props {
    objectType: Ontology.ObjectType
}

/** An object type at a glance: what it is, its properties, the actions on it, its links, and its data. */
export function ObjectTypeOverview({ objectType }: Props) {
    return (
        <>
            <Header objectType={objectType} />
            <MetadataCard objectType={objectType} />

            <div className='grid grid-cols-2 items-start gap-5'>
                <PropertiesCard objectType={objectType} />
                <ActionTypesCard objectType={objectType} />
            </div>

            <LinkTypesCard objectType={objectType} />
            <DataCard objectType={objectType} />
        </>
    )
}

/** Its icon, name and kind. */
function Header({ objectType }: Props) {
    const propertyCount = Object.keys(objectType.properties).length

    return (
        <header className='flex items-center gap-3 pt-2'>
            <TypeIcon ui={objectType.ui} size={40} />
            <div className='flex min-w-0 flex-col'>
                <h1 className='truncate type-page-title'>{objectType.name}</h1>
                <span className='type-secondary'>
                    Object type · {number(propertyCount)} {propertyCount === 1 ? 'property' : 'properties'}
                </span>
            </div>
        </header>
    )
}

/** Its names, description and place on the left; when it was made and changed, and its RID, on the right. */
function MetadataCard({ objectType }: Props) {
    const [path, [pathRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, objectType.rid),
        query => [query.path(objectType.rid)],
    )

    const [, [usersRequest]] = IdentitySDK.useWith(() => null, query => [query.users])

    if (pathRequest.isPending || usersRequest.isPending)
        return <MetadataSkeleton />

    const creator = objectType.createdBy ? usersRequest.data?.[objectType.createdBy] : undefined

    return (
        <Card.Root className='grid grid-cols-[1fr_20rem] gap-0 py-0'>
            <Details className='grid-cols-[9rem_1fr] p-4'>
                <Detail label='Plural name'>{objectType.pluralDisplayName}</Detail>
                <Detail label='Description'>
                    {objectType.description ?? <span className='text-muted-foreground'>No description</span>}
                </Detail>
                <Detail label='API name'>{objectType.apiName}</Detail>
                <Detail label='Location'>
                    <span className='flex min-w-0 flex-wrap items-center gap-x-1'>
                        {path.slice(0, -1).map(ancestor => (
                            <Fragment key={ancestor.rid}>
                                <span className='text-muted-foreground'>/</span>
                                <Link {...resourceRoute(ancestor.type, ancestor.rid)} className='truncate hover:underline'>
                                    {ancestor.name}
                                </Link>
                            </Fragment>
                        ))}
                    </span>
                </Detail>
            </Details>

            <Details className='content-start border-l p-4'>
                <Detail label='Created'>
                    <span title={dateTime(objectType.createdAt)}>
                        {ago(objectType.createdAt)} by {creator?.displayName ?? 'the system'}
                    </span>
                </Detail>
                <Detail label='Last edited'>
                    <span title={dateTime(objectType.updatedAt)}>{ago(objectType.updatedAt)}</span>
                </Detail>
                <Detail label='RID'>
                    <Copyable value={objectType.rid} what='RID' />
                </Detail>
            </Details>
        </Card.Root>
    )
}

/** The metadata card's shape while it loads. */
function MetadataSkeleton() {
    return (
        <Card.Root className='grid grid-cols-[1fr_20rem] gap-0 py-0' role='status' aria-label='Loading details'>
            <Details className='grid-cols-[9rem_1fr] p-4'>
                {METADATA_SKELETON_ROWS.map(row => (
                    <Fragment key={row}>
                        <Skeleton className='h-4 w-20' />
                        <Skeleton className='h-4 w-48' />
                    </Fragment>
                ))}
            </Details>
            <div className='border-l p-4'>
                <Skeleton className='h-4 w-40' />
            </div>
        </Card.Root>
    )
}

/** Its properties: the title and primary key first, then the rest, in display order. */
function PropertiesCard({ objectType }: Props) {
    const apiNames = Object.keys(objectType.properties)

    const roles = apiNames.filter(apiName => isRole(objectType, apiName))
    const others = apiNames.filter(apiName => !isRole(objectType, apiName))

    return (
        <ObjectTypeCard title='Properties' count={apiNames.length}>
            <ul className='flex flex-col py-2'>
                {roles.map(apiName => <PropertyRow key={apiName} objectType={objectType} apiName={apiName} />)}
            </ul>

            {others.length > 0 && (
                <>
                    <hr className='mx-4' />
                    <ul className='flex flex-col py-2'>
                        {others.map(apiName => <PropertyRow key={apiName} objectType={objectType} apiName={apiName} />)}
                    </ul>
                </>
            )}
        </ObjectTypeCard>
    )
}

interface PropertyRowProps {
    objectType: Ontology.ObjectType
    apiName:    Ontology.Property.ApiName
}

function PropertyRow({ objectType, apiName }: PropertyRowProps) {
    const property = objectType.properties[apiName]

    return (
        <li className='flex h-8 items-center gap-2 px-4 type-body'>
            <PropertyTypeIcon type={property.type} />
            <span className='truncate'>{property.displayName}</span>
            <PropertyRoles
                isTitle={apiName === objectType.titleProperty}
                isPrimaryKey={apiName === objectType.primaryKey}
            />
        </li>
    )
}

/** Its action types: the ways to change its objects. */
function ActionTypesCard({ objectType }: Props) {
    const [, [actionTypesRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectTypeActionTypes(objectType.rid)],
    )

    if (actionTypesRequest.isPending)
        return (
            <ObjectTypeCard title='Action types'>
                <ObjectTypeCardSkeleton />
            </ObjectTypeCard>
        )

    if (actionTypesRequest.error)
        return (
            <ObjectTypeCard title='Action types'>
                <div className='p-4'><ErrorNotice error={actionTypesRequest.error} /></div>
            </ObjectTypeCard>
        )

    const actionTypes = actionTypesRequest.data

    return (
        <ObjectTypeCard title='Action types' count={actionTypes.length}>
            {actionTypes.length === 0 && <p className='p-4 type-secondary'>No action types yet.</p>}

            <ul className='flex flex-col py-2'>
                {actionTypes.map(actionType => (
                    <li key={actionType.rid} className='flex h-8 items-center gap-2 px-4 type-body'>
                        <TypeIcon ui={actionType.ui} />
                        <span className='truncate'>{actionType.name}</span>
                        <span className='ml-auto shrink-0 type-secondary'>{KIND_LABELS[actionType.rule.kind]}</span>
                    </li>
                ))}
            </ul>
        </ObjectTypeCard>
    )
}

/** Its link types, from its side: what each is called from here, where it leads, and what backs it. */
function LinkTypesCard({ objectType }: Props) {
    const [, [linkTypesRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectTypeLinkTypes(objectType.rid)],
    )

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
        return (
            <ObjectTypeCard title='Link types'>
                <ObjectTypeCardSkeleton />
            </ObjectTypeCard>
        )

    if (linkTypesRequest.error || objectTypesRequest.error)
        return (
            <ObjectTypeCard title='Link types'>
                <div className='p-4'><ErrorNotice error={linkTypesRequest.error ?? objectTypesRequest.error} /></div>
            </ObjectTypeCard>
        )

    const ends = getEnds(objectType.rid, linkTypesRequest.data)
    const objectTypes = objectTypesRequest.data ?? {}

    if (ends.length === 0)
        return (
            <ObjectTypeCard title='Link types' count={0}>
                <p className='p-4 type-secondary'>No link types yet.</p>
            </ObjectTypeCard>
        )

    return (
        <ObjectTypeCard title='Link types' count={linkTypesRequest.data.length}>
            <Table.Root className='whitespace-nowrap'>
                <Table.Header>
                    <Table.Row>
                        <Table.Head className='pl-4'>Link</Table.Head>
                        <Table.Head>Leads to</Table.Head>
                        <Table.Head>Backed by</Table.Head>
                    </Table.Row>
                </Table.Header>
                <Table.Body>
                    {ends.map(({ linkType, side }) => (
                        <LinkTypeRow
                            key={`${linkType.rid}-${side}`}
                            linkType={linkType}
                            side={side}
                            to={objectTypes[linkType.sides[Ontology.LinkType.getOtherSide(side)].objectTypeRid]}
                        />
                    ))}
                </Table.Body>
            </Table.Root>
        </ObjectTypeCard>
    )
}

interface LinkTypeRowProps {
    linkType: Ontology.LinkType
    side:     Ontology.LinkType.SideKey
    /** The other side's object type; none if the user can't read it. */
    to:       Ontology.ObjectType.Meta | undefined
}

/** A link from one of its sides: its name from there, and the object types it leads to — one, or many. */
function LinkTypeRow({ linkType, side, to }: LinkTypeRowProps) {
    const from = linkType.sides[side]

    return (
        <Table.Row>
            <Table.Cell className='pl-4'>{from.displayName}</Table.Cell>
            <Table.Cell>
                <span className='flex items-center gap-1.5'>
                    <span className='type-secondary'>{from.cardinality === 'one' ? 'One' : 'Many'}</span>
                    <LinkedObjectType objectType={to} />
                </span>
            </Table.Cell>
            <Table.Cell>{BACKING_LABELS[linkType.backing.kind]}</Table.Cell>
        </Table.Row>
    )
}

/** An object type by its icon and name, linked to its page; a placeholder for one the user can't see. */
function LinkedObjectType({ objectType }: { objectType: Ontology.ObjectType.Meta | undefined }) {
    if (!objectType)
        return <span className='text-muted-foreground'>Hidden object type</span>

    return (
        <Link
            to='/ontology-studio/object-types/$rid'
            params={{ rid: objectType.rid }}
            className='flex items-center gap-1.5 hover:underline'
        >
            <TypeIcon ui={objectType.ui} />
            {objectType.name}
        </Link>
    )
}

/** The dataset its objects are read from, and when it last changed. */
function DataCard({ objectType }: Props) {
    const datasetRid = objectType.backingDatasetRid

    const [dataset, [datasetRequest, latestRequest]] = CatalogSDK.useWith(
        state => state.datasets[datasetRid],
        query => [query.dataset(datasetRid), query.latestTransaction(datasetRid)],
    )

    if (datasetRequest.isPending || latestRequest.isPending)
        return (
            <ObjectTypeCard title='Data'>
                <ObjectTypeCardSkeleton />
            </ObjectTypeCard>
        )

    if (datasetRequest.error || latestRequest.error)
        return (
            <ObjectTypeCard title='Data'>
                <div className='p-4'><ErrorNotice error={datasetRequest.error ?? latestRequest.error} /></div>
            </ObjectTypeCard>
        )

    const finishedAt = latestRequest.data.transaction?.finishedAt ?? null

    return (
        <ObjectTypeCard title='Data'>
            <div className='flex h-12 items-center gap-2 px-4 type-body'>
                <ResourceIcon type='dataset' size='xs' />
                <Link {...resourceRoute('dataset', dataset.rid)} className='truncate text-primary hover:underline'>
                    {dataset.name}
                </Link>
                <span className='type-secondary'>backs its objects</span>
                <span className='ml-auto shrink-0 type-secondary' title={finishedAt ? dateTime(finishedAt) : undefined}>
                    {finishedAt ? `Updated ${ago(finishedAt)}` : 'No data yet'}
                </span>
            </div>
        </ObjectTypeCard>
    )
}

// A property shown first: the title or the primary key.
function isRole(objectType: Ontology.ObjectType, apiName: Ontology.Property.ApiName): boolean {
    return apiName === objectType.titleProperty || apiName === objectType.primaryKey
}

// Each side of each link that's on this object type: two for a self-link.
function getEnds(rid: Ontology.ObjectType.Rid, linkTypes: Ontology.LinkType[]) {
    const ends: { linkType: Ontology.LinkType; side: Ontology.LinkType.SideKey }[] = []

    for (const linkType of linkTypes) {
        for (const side of Ontology.LinkType.SideKey.options) {
            if (linkType.sides[side].objectTypeRid === rid)
                ends.push({ linkType, side })
        }
    }

    return ends
}
