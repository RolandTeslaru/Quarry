import { Ontology } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectDetails } from '@/SDKs/OntologySDK/ui/objects/ObjectDetails'
import { ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ObjectSelectorContext } from './sdk/context'



export function Inspector() {

    const [inspected, detailsOpen] = ObjectSelectorContext.useStore(s => [s.inspected, s.detailsOpen])

    return (
        <div inert={!detailsOpen} className='flex h-full w-(--panel-width) flex-col'>
            <InspectedObject item={inspected} />
        </div>
    )
}



interface Props {
    item: Ontology.Object.Meta | null
}



function InspectedObject({ item }: Props) {

    const [, [type, object]] = OntologySDK.useWith(
        () => null,
        query => [
            query.objectType.get(item && Ontology.Object.getTypeRid(item.rid)),
            query.object.get(item && item.rid),
        ],
    )

    function retry() {
        if (type.isError)
            void type.refetch()

        if (object.isError)
            void object.refetch()
    }

    if (!item)
        return <NonIdealState icon='properties' description='Click an object to inspect its properties.' />

    if (type.isError || object.isError)
        return (
            <div className='p-4'>
                <ErrorNotice error={type.error ?? object.error} />
                <Button size='sm' icon='refresh' onClick={retry}>Retry</Button>
            </div>
        )

    if (type.isPending || object.isPending)
        return <Skeleton className='m-4 h-48' />

    return (
        <ScrollArea.Root key={item.rid} className='min-h-0 flex-1'>
            <div className='flex flex-col gap-3 p-4'>
                <DialogSDK.SplitTemplate.Header>
                    <ObjectInstanceIcon ui={type.data.ui} size={32} />
                    <div className='min-w-0'>
                        <span className='type-secondary'>{type.data.name}</span>
                        <DialogSDK.SplitTemplate.Title>
                            <span className='wrap-anywhere'>{item.title || Ontology.Object.getPrimaryKey(item.rid)}</span>
                        </DialogSDK.SplitTemplate.Title>
                    </div>
                </DialogSDK.SplitTemplate.Header>

                <ObjectDetails object={object.data} type={type.data} />
            </div>
        </ScrollArea.Root>
    )
}
