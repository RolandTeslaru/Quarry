import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Ontology, type Dataset } from '@quarry/shared/domain'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { Detail, Details } from '@/components/Details'
import { ResourceIcon } from '@/components/ResourceIcon'
import { BACKING_ICONS, BACKING_LABELS } from '../constants'
import { MetadataCard } from './MetadataCard'
import { PropertyRoles, TypeCard } from './TypeCard'

import LinkType = Ontology.LinkType

// The join methods, in the order Foundry offers them.
const BACKING_KINDS = Object.keys(BACKING_LABELS) as LinkType.Backing['kind'][]

/** What each join method means, under the choice. */
const BACKING_DESCRIPTIONS: Record<LinkType.Backing['kind'], string> = {
    'foreign-key': 'A property on one side holds the other side’s primary key.',
    'dataset':     'A join dataset pairs the objects: a column per side, each holding that side’s primary key.',
    'object':      'An intermediary object type pairs the objects: a property per side, each holding that side’s primary key.',
}

interface Props {
    linkType:    Ontology.LinkType
    /** The object types it names; one missing is one the user can't read. */
    objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType>
}

/** A link type at a glance: what it joins, how, and how it reads from each side. */
export function LinkTypeOverview({ linkType, objectTypes }: Props) {
    return (
        <>
            <Header linkType={linkType} objectTypes={objectTypes} />

            <MetadataCard resource={linkType}>
                <Detail label='Name'>{linkType.name}</Detail>
            </MetadataCard>

            <ConfigurationCard linkType={linkType} objectTypes={objectTypes} />

            {LinkType.SideKey.options.map(side => (
                <DirectionCard key={side} linkType={linkType} side={side} objectTypes={objectTypes} />
            ))}
        </>
    )
}

/** The object types it joins, and how many of each: `Many-to-one link type`. */
function Header({ linkType, objectTypes }: Props) {
    const { sides: { from, to }, backing } = linkType

    // Many from's to one to: what the to side gets, then what the from side gets.
    const cardinality = `${capitalize(LinkType.getCardinality(backing, 'to'))}-to-${LinkType.getCardinality(backing, 'from')}`

    return (
        <header className='flex flex-col gap-0.5 pt-2'>
            <h1 className='flex min-w-0 items-center gap-2 type-page-title'>
                <ObjectTypeTitle objectType={objectTypes[from.objectTypeRid]} />
                <Icon name='link' size={14} className='shrink-0 text-muted-foreground' />
                <ObjectTypeTitle objectType={objectTypes[to.objectTypeRid]} />
            </h1>
            <span className='type-secondary'>
                {cardinality} link type · {BACKING_LABELS[linkType.backing.kind]}
            </span>
        </header>
    )
}

function ObjectTypeTitle({ objectType }: { objectType: Ontology.ObjectType | undefined }) {
    if (!objectType)
        return <span className='text-muted-foreground'>Hidden object type</span>

    return (
        <Link
            to='/ontology-studio/object-types/$rid'
            params={{ rid: objectType.rid }}
            className='flex min-w-0 items-center gap-2 text-foreground hover:underline'
        >
            <ObjectTypeIcon ui={objectType.ui} size={28} />
            <span className='truncate'>{objectType.name}</span>
        </Link>
    )
}

/** How the objects are paired: the join method, then what holds each side's key. */
function ConfigurationCard({ linkType, objectTypes }: Props) {
    const kind = linkType.backing.kind

    return (
        <TypeCard title='Configuration'>
            <div className='flex flex-col gap-3 p-4'>
                <span className='type-label font-medium'>Join method</span>

                <div className='grid grid-cols-3 gap-3'>
                    {BACKING_KINDS.map(candidate => (
                        <div
                            key={candidate}
                            aria-current={candidate === kind ? 'true' : undefined}
                            className={cn(
                                'flex h-11 items-center gap-2.5 rounded-md border px-3 type-label',
                                candidate === kind
                                    ? 'border-primary bg-primary/5 font-medium text-primary'
                                    : 'bg-muted/40 text-muted-foreground',
                            )}
                        >
                            <Icon name={BACKING_ICONS[candidate]} size={16} />
                            {BACKING_LABELS[candidate]}
                        </div>
                    ))}
                </div>

                <p className='type-secondary'>{BACKING_DESCRIPTIONS[kind]}</p>

                <div className='flex items-center justify-center gap-3 rounded-md border bg-muted/40 p-6'>
                    <Join linkType={linkType} objectTypes={objectTypes} />
                </div>
            </div>
        </TypeCard>
    )
}

/** The boxes holding the keys, joined by arrows: a foreign key points at the other side's primary key; a join sits between the sides. */
function Join({ linkType, objectTypes }: Props) {
    const { sides, backing } = linkType
    const from = objectTypes[sides.from.objectTypeRid]
    const to   = objectTypes[sides.to.objectTypeRid]

    switch (backing.kind) {
        case 'foreign-key': {
            const keySide = backing.foreignKey.side
            const holder = objectTypes[sides[keySide].objectTypeRid]
            const target = objectTypes[sides[LinkType.getOtherSide(keySide)].objectTypeRid]

            return (
                <>
                    <ObjectTypeBox objectType={holder} apiNames={[backing.foreignKey.property]} />
                    <Icon name='arrow-right' className='shrink-0 text-muted-foreground' />
                    <ObjectTypeBox objectType={target} apiNames={target ? [target.primaryKey] : []} />
                </>
            )
        }

        case 'dataset':
            return (
                <>
                    <ObjectTypeBox objectType={from} apiNames={from ? [from.primaryKey] : []} />
                    <Icon name='arrows-horizontal' className='shrink-0 text-muted-foreground' />
                    <DatasetBox datasetRid={backing.datasetRid} columns={[backing.columns.from, backing.columns.to]} />
                    <Icon name='arrows-horizontal' className='shrink-0 text-muted-foreground' />
                    <ObjectTypeBox objectType={to} apiNames={to ? [to.primaryKey] : []} />
                </>
            )

        case 'object':
            return (
                <>
                    <ObjectTypeBox objectType={from} apiNames={from ? [from.primaryKey] : []} />
                    <Icon name='arrows-horizontal' className='shrink-0 text-muted-foreground' />
                    <ObjectTypeBox
                        objectType={objectTypes[backing.objectTypeRid]}
                        apiNames={[backing.foreignKeys.from, backing.foreignKeys.to]}
                    />
                    <Icon name='arrows-horizontal' className='shrink-0 text-muted-foreground' />
                    <ObjectTypeBox objectType={to} apiNames={to ? [to.primaryKey] : []} />
                </>
            )
    }
}

interface ObjectTypeBoxProps {
    objectType: Ontology.ObjectType | undefined
    /** Its properties that hold keys. */
    apiNames:   Ontology.Property.ApiName[]
}

/** An object type in the join, with the properties that hold its keys. */
function ObjectTypeBox({ objectType, apiNames }: ObjectTypeBoxProps) {
    if (!objectType)
        return <JoinBox title={<span className='text-muted-foreground'>Hidden object type</span>}>{null}</JoinBox>

    const title = (
        <>
            <ObjectTypeIcon ui={objectType.ui} />
            <span className='truncate'>{objectType.name}</span>
        </>
    )

    return (
        <JoinBox title={title}>
            {apiNames.map(apiName => (
                <li key={apiName} className='flex h-8 items-center gap-2 px-3 type-body'>
                    <PropertyTypeIcon type={objectType.properties[apiName].type} />
                    <span className='truncate'>{objectType.properties[apiName].displayName}</span>
                    <PropertyRoles isTitle={false} isPrimaryKey={apiName === objectType.primaryKey} />
                </li>
            ))}
        </JoinBox>
    )
}

interface DatasetBoxProps {
    datasetRid: Dataset.Rid
    columns:    string[]
}

/** The join dataset, with its column for each side. */
function DatasetBox({ datasetRid, columns }: DatasetBoxProps) {
    const [dataset, [datasetRequest]] = DatasetsSDK.useWith(
        state => state.datasets[datasetRid],
        query => [query.dataset(datasetRid)],
    )

    const title = (
        <>
            <ResourceIcon type='dataset' size='xs' />
            {datasetRequest.isPending
                ? <Skeleton className='h-4 w-24' />
                : <span className='truncate'>{dataset?.name ?? 'Hidden dataset'}</span>}
        </>
    )

    return (
        <JoinBox title={title}>
            {columns.map(column => (
                <li key={column} className='flex h-8 items-center px-3 type-body'>
                    <span className='truncate'>{column}</span>
                </li>
            ))}
        </JoinBox>
    )
}

interface JoinBoxProps {
    title:    ReactNode
    children: ReactNode
}

function JoinBox({ title, children }: JoinBoxProps) {
    return (
        <div className='flex w-56 min-w-0 flex-col rounded-md border bg-card'>
            <div className='flex h-9 items-center gap-2 border-b px-3 type-label font-medium'>{title}</div>
            <ul className='flex flex-col py-1'>{children}</ul>
        </div>
    )
}

interface DirectionCardProps {
    linkType:    Ontology.LinkType
    side:        LinkType.SideKey
    objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType>
}

/** The link read from one side: what each of its objects has, and what that's called in apps and in code. */
function DirectionCard({ linkType, side, objectTypes }: DirectionCardProps) {
    const end = linkType.sides[side]
    const cardinality = LinkType.getCardinality(linkType.backing, side)
    const from = objectTypes[end.objectTypeRid]
    const to = objectTypes[linkType.sides[LinkType.getOtherSide(side)].objectTypeRid]

    const title = (
        <span className='flex min-w-0 items-center gap-2'>
            <ObjectTypeChip objectType={from} />
            <Icon name='arrow-right' size={12} className='shrink-0 text-muted-foreground' />
            <ObjectTypeChip objectType={to} />
        </span>
    )

    return (
        <TypeCard title={title}>
            <p className='flex flex-wrap items-center justify-center gap-1.5 border-b bg-muted/40 py-6 type-body'>
                Each
                <ObjectTypeChip objectType={from} bordered />
                has
                <span className='font-semibold'>{cardinality}</span>
                <ObjectTypeChip objectType={to} label={end.displayName} bordered />
            </p>

            <Details className='grid-cols-[9rem_1fr] p-4'>
                <Detail label='Name'>{end.displayName}</Detail>
                <Detail label='API name'>
                    {from && <span className='text-muted-foreground'>{Ontology.Naming.getCamelCase(from.apiName)}.</span>}
                    {end.apiName}
                    <span className='text-muted-foreground'>{cardinality === 'one' ? '.get()' : '.all()'}</span>
                </Detail>
            </Details>
        </TypeCard>
    )
}

interface ObjectTypeChipProps {
    objectType: Ontology.ObjectType | undefined
    /** In place of its name: a side's name for its objects. */
    label?:     string
    /** Framed, as a chip in a sentence. */
    bordered?:  boolean
}

/** An object type by its icon and name, or a placeholder for one the user can't see. */
function ObjectTypeChip({ objectType, label, bordered = false }: ObjectTypeChipProps) {
    if (!objectType)
        return <span className='text-muted-foreground'>Hidden object type</span>

    return (
        <span className={cn('inline-flex min-w-0 items-center gap-1.5', bordered && 'rounded-md border bg-card px-1.5 py-0.5 font-medium')}>
            <ObjectTypeIcon ui={objectType.ui} size={16} />
            <span className='truncate'>{label ?? objectType.name}</span>
        </span>
    )
}

function capitalize(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1)
}
