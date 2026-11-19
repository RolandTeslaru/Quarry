import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Ontology } from '@quarry/shared/domain'
import { Detail } from '@/components/Details'
import { DatasetCard } from './DatasetCard'
import { TypeCard } from './TypeCard'

interface Props {
    linkType:    Ontology.LinkType
    /** The object types it names; one missing is one the user can't read. */
    objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType>
}

/** Where its links come from: a join dataset of its own, or an object type's data. */
export function LinkTypeDatasources({ linkType, objectTypes }: Props) {
    return (
        <>
            <header className='flex flex-col pt-2'>
                <h1 className='type-page-title'>Datasources</h1>
                <span className='type-secondary'>Where its links are read from.</span>
            </header>

            <Datasource linkType={linkType} objectTypes={objectTypes} />
        </>
    )
}

function Datasource({ linkType, objectTypes }: Props) {
    const { sides, backing } = linkType

    switch (backing.kind) {
        case 'dataset':
            return (
                <DatasetCard title='Join dataset' datasetRid={backing.datasetRid}>
                    {Ontology.LinkType.SideKey.options.map(side => (
                        <Detail key={side} label={getName(objectTypes[sides[side].objectTypeRid])}>
                            Column {backing.columns[side]} holds its primary key
                        </Detail>
                    ))}
                </DatasetCard>
            )

        case 'foreign-key': {
            const holder = objectTypes[sides[backing.foreignKey.side].objectTypeRid]
            const property = holder?.properties[backing.foreignKey.property]

            return (
                <ObjectTypeSource objectType={holder}>
                    It has no dataset of its own: {getName(holder)}’s {property?.displayName ?? 'foreign key'} property
                    holds each link, read from that object type’s backing dataset.
                </ObjectTypeSource>
            )
        }

        case 'object': {
            const intermediary = objectTypes[backing.objectTypeRid]

            return (
                <ObjectTypeSource objectType={intermediary}>
                    It has no dataset of its own: each {getName(intermediary)} object is a link, read from that object
                    type’s backing dataset.
                </ObjectTypeSource>
            )
        }
    }
}

interface ObjectTypeSourceProps {
    objectType: Ontology.ObjectType | undefined
    children:   ReactNode
}

/** Links read from an object type's data: why, and a way to its datasources. */
function ObjectTypeSource({ objectType, children }: ObjectTypeSourceProps) {
    return (
        <TypeCard title='Datasource'>
            <div className='flex items-center gap-4 p-4'>
                <p className='flex-1 type-body'>{children}</p>

                {objectType && (
                    <Button asChild icon='database'>
                        <Link
                            to='/ontology-studio/object-types/$rid'
                            params={{ rid: objectType.rid }}
                            search={{ page: 'datasources' }}
                        >
                            Its datasources
                        </Link>
                    </Button>
                )}
            </div>
        </TypeCard>
    )
}

function getName(objectType: Ontology.ObjectType | undefined): string {
    return objectType?.name ?? 'A hidden object type'
}
