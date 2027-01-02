import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { ObjectInspector } from '@/SDKs/OntologySDK/ui/ObjectInspector'
import { ObjectSelectorContext } from './sdk/context'



export function Inspector() {

    const [inspected, detailsOpen] = ObjectSelectorContext.useStore(s => [s.inspected, s.detailsOpen])

    return (
        <div inert={!detailsOpen} className='flex h-full w-(--panel-width) flex-col'>
            {!inspected && <NonIdealState icon='properties' description='Click an object to inspect its properties.' />}
            {inspected && <ObjectInspector rid={inspected.rid} />}
        </div>
    )
}
