import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Drawer } from '@quarry/standard-ui/foundations/drawer'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ObjectPreview } from '@/SDKs/OntologySDK/ui/ObjectSearch/ObjectPreview'
import { ObjectProperties } from '@/SDKs/OntologySDK/ui/ObjectSearch/ObjectProperties'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'

import ObjectType = Ontology.ObjectType
import OObject    = Ontology.Object

interface Props {
    items:      OObject.Meta[]
    types:      Record<ObjectType.Rid, ObjectType.Meta> | undefined
    objectType: ObjectType | undefined
}



export function ObjectResults({ items, types, objectType }: Props) {

    if (!items.length)
        return (
            <Empty
                icon='search'
                title='No objects found'
                description='Try a different search or remove a filter.'
            />
        )

    return (
        <ListView.Root onCard aria-label='Search results'>
            <ListView.Body>
                {items.map(item => (
                    <ObjectRow
                        key={item.rid}
                        item={item}
                        type={objectType ?? types?.[OObject.getTypeRid(item.rid)]}
                    />
                ))}
            </ListView.Body>
        </ListView.Root>
    )
}

interface ObjectProps {
    item: OObject.Meta
    type: ObjectType.Meta | ObjectType | undefined
}



function ObjectRow({ item, type }: ObjectProps) {
    return (
        <ListView.Row>
            <ListView.Cell className='p-0'>
                <Drawer.Root direction='right' autoFocus>
                    <Drawer.Trigger asChild>
                        <Button
                            variant='minimal'
                            shouldBounce={false}
                            className='h-auto w-full justify-start gap-3 px-2 py-2.5 text-left font-normal'
                        >
                            <ObjectPreview item={item} type={type} />
                            <Icon name='chevron-right' className='text-muted-foreground' />
                        </Button>
                    </Drawer.Trigger>

                    <Drawer.Content className='surface-panel shadow-xl'>
                        <ObjectDetails item={item} type={type} />
                    </Drawer.Content>
                </Drawer.Root>
            </ListView.Cell>
        </ListView.Row>
    )
}



function ObjectDetails({ item, type }: ObjectProps) {

    const { rid, title } = item
    const objectTypeRid = OObject.getTypeRid(rid)
    const primaryKey    = OObject.getPrimaryKey(rid)

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.object.get(rid)],
    )

    const definitions = type && 'properties' in type ? type.properties : undefined

    return (
        <>
            <Drawer.Header className='flex-row items-start gap-3 border-b'>
                {type && <ObjectInstanceIcon ui={type.ui} size={40} />}

                <div className='min-w-0 flex-1'>
                    <Drawer.Title className='type-section-title wrap-anywhere'>
                        {title || primaryKey}
                    </Drawer.Title>
                    <Drawer.Description className='type-secondary wrap-anywhere'>
                        {type?.name}
                        {title && title !== primaryKey && <span> · {primaryKey}</span>}
                    </Drawer.Description>
                </div>

                <Drawer.Close asChild>
                    <Button variant='minimal' icon='cross' aria-label='Close object details' />
                </Drawer.Close>
            </Drawer.Header>

            <Drawer.Body data-vaul-no-drag className='min-h-0 overflow-y-auto px-4'>
                {!definitions && <IndexationNotice objectTypeRid={objectTypeRid} />}

                {request.isPending && <Skeleton className='h-48' />}
                <ErrorNotice error={request.error} />
                {request.data === null && <p className='type-secondary'>Object unavailable</p>}
                {request.data && <ObjectProperties properties={request.data.properties} definitions={definitions} />}
            </Drawer.Body>
        </>
    )
}
