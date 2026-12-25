import { Link } from '@tanstack/react-router'
import { Table } from '@quarry/standard-ui/foundations/table'
import { Foundations, Ontology } from '@quarry/shared/domain'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'
import { ActionTypeIcon, ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { Detail } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ago, dateTime, number } from '@/utils/format'
import { BACKING_LABELS, KIND_LABELS } from '../constants'
import { MetadataCard } from './MetadataCard'
import { PropertyRoles, TypeCard, TypeCardSkeleton } from './TypeCard'

interface Props {
    objectType: Ontology.ObjectType
}

/** An object type at a glance: what it is, its properties, the actions on it, its links, and its data. */
export function ObjectTypeOverview({ objectType }: Props) {
    return (
        <>
            <Header objectType={objectType} />
            <MetadataCard resource={objectType}>
                <Detail label='Plural name'>{objectType.pluralDisplayName}</Detail>
                <Detail label='API name'>{objectType.apiName}</Detail>
            </MetadataCard>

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
            <ObjectTypeIcon ui={objectType.ui} size={40} />
            <div className='flex min-w-0 flex-col'>
                <h1 className='truncate type-page-title'>{objectType.name}</h1>
                <span className='type-secondary'>
                    Object type · {number(propertyCount)} {propertyCount === 1 ? 'property' : 'properties'}
                </span>
            </div>
        </header>
    )
}

/** Its properties: the title and primary key first, then the rest, in display order. */
function PropertiesCard({ objectType }: Props) {
    const apiNames = Foundations.getKeys(objectType.properties)

    const roles = apiNames.filter(apiName => isRole(objectType, apiName))
    const others = apiNames.filter(apiName => !isRole(objectType, apiName))

    return (
        <TypeCard title='Properties' count={apiNames.length}>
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
        </TypeCard>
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
            <TypeCard title='Action types'>
                <TypeCardSkeleton />
            </TypeCard>
        )

    if (actionTypesRequest.error)
        return (
            <TypeCard title='Action types'>
                <div className='p-4'><ErrorNotice error={actionTypesRequest.error} /></div>
            </TypeCard>
        )

    const actionTypes = actionTypesRequest.data

    return (
        <TypeCard title='Action types' count={actionTypes.length}>
            {actionTypes.length === 0 && <p className='p-4 type-secondary'>No action types yet.</p>}

            <ul className='flex flex-col py-2'>
                {actionTypes.map(actionType => (
                    <li key={actionType.rid} className='flex h-8 items-center gap-2 px-4 type-body'>
                        <ActionTypeIcon ui={actionType.ui} />
                        <span className='truncate'>{actionType.name}</span>
                        <span className='ml-auto shrink-0 type-secondary'>{actionType.effects.map(effect => KIND_LABELS[effect.kind]).join(', ')}</span>
                    </li>
                ))}
            </ul>
        </TypeCard>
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
        rids.add(linkType.sides.from.objectTypeRid)
        rids.add(linkType.sides.to.objectTypeRid)
    }

    const [, [objectTypesRequest]] = OntologySDK.useWith(
        () => null,
        query => [{ ...query.objectTypeMetasByRid([...rids]), enabled: rids.size > 0 }],
    )

    if (linkTypesRequest.isPending || (rids.size > 0 && objectTypesRequest.isPending))
        return (
            <TypeCard title='Link types'>
                <TypeCardSkeleton />
            </TypeCard>
        )

    if (linkTypesRequest.error || objectTypesRequest.error)
        return (
            <TypeCard title='Link types'>
                <div className='p-4'><ErrorNotice error={linkTypesRequest.error ?? objectTypesRequest.error} /></div>
            </TypeCard>
        )

    const ends = getEnds(objectType.rid, linkTypesRequest.data)
    const objectTypes = objectTypesRequest.data ?? {}

    if (ends.length === 0)
        return (
            <TypeCard title='Link types' count={0}>
                <p className='p-4 type-secondary'>No link types yet.</p>
            </TypeCard>
        )

    return (
        <TypeCard title='Link types' count={linkTypesRequest.data.length}>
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
        </TypeCard>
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
    const cardinality = Ontology.LinkType.getCardinality(linkType.backing, side)

    return (
        <Table.Row>
            <Table.Cell className='pl-4'>
                <Link to='/ontology-studio/link-types/$rid' params={{ rid: linkType.rid }} className='hover:underline'>
                    {from.displayName}
                </Link>
            </Table.Cell>
            <Table.Cell>
                <span className='flex items-center gap-1.5'>
                    <span className='type-secondary'>{cardinality === 'one' ? 'One' : 'Many'}</span>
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
            <ObjectTypeIcon ui={objectType.ui} />
            {objectType.name}
        </Link>
    )
}

/** The dataset its objects are read from, and when it last changed. */
function DataCard({ objectType }: Props) {
    const datasetRid = objectType.backingDatasetRid

    const [dataset, [datasetRequest, latestRequest]] = DatasetsSDK.useWith(
        state => state.datasets[datasetRid],
        query => [query.dataset(datasetRid), query.latestTransaction(datasetRid)],
    )

    if (datasetRequest.isPending || latestRequest.isPending)
        return (
            <TypeCard title='Data'>
                <TypeCardSkeleton />
            </TypeCard>
        )

    if (datasetRequest.error || latestRequest.error)
        return (
            <TypeCard title='Data'>
                <div className='p-4'><ErrorNotice error={datasetRequest.error ?? latestRequest.error} /></div>
            </TypeCard>
        )

    const finishedAt = latestRequest.data.transaction?.finishedAt ?? null

    return (
        <TypeCard title='Data'>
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
        </TypeCard>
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
