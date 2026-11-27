import { Button } from '@quarry/standard-ui/foundations/button'
import { Table } from '@quarry/standard-ui/foundations/table'
import type { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'
import { PropertyRoles, TypeCard } from './TypeCard'

interface Props {
    objectType: Ontology.ObjectType
}

/** Its properties in display order: what apps and code call each, and the backing dataset's column it's read from. */
export function ObjectTypeProperties({ objectType }: Props) {
    const properties = Object.entries(objectType.properties)

    return (
        <>
            <header className='flex items-end justify-between gap-4 pt-2'>
                <div className='flex flex-col'>
                    <h1 className='type-page-title'>Properties</h1>
                    <span className='type-secondary'>Each is read from a column of the backing dataset.</span>
                </div>
                <Button icon='edit' onClick={() => OntologySDK.dialogs.objectType.openEditProperties(objectType)}>
                    Edit
                </Button>
            </header>

            <TypeCard title='Properties' count={properties.length}>
                <Table.Root className='whitespace-nowrap'>
                    <Table.Header>
                        <Table.Row>
                            <Table.Head className='pl-4'>Name</Table.Head>
                            <Table.Head>API name</Table.Head>
                            <Table.Head>Column</Table.Head>
                            <Table.Head>Description</Table.Head>
                        </Table.Row>
                    </Table.Header>
                    <Table.Body>
                        {properties.map(([apiName, property]) => (
                            <Table.Row key={apiName}>
                                <Table.Cell className='pl-4'>
                                    <span className='flex items-center gap-2'>
                                        <PropertyTypeIcon type={property.type} />
                                        {property.displayName}
                                        <PropertyRoles
                                            isTitle={apiName === objectType.titleProperty}
                                            isPrimaryKey={apiName === objectType.primaryKey}
                                        />
                                    </span>
                                </Table.Cell>
                                <Table.Cell className='text-muted-foreground'>{apiName}</Table.Cell>
                                <Table.Cell>{property.column}</Table.Cell>
                                <Table.Cell className='max-w-64 truncate text-muted-foreground'>{property.description ?? ''}</Table.Cell>
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table.Root>
            </TypeCard>
        </>
    )
}
