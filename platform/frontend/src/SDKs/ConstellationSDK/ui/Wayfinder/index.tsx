import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStack } from '@quarry/standard-ui/foundations/panelStack'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ConstellationSDK } from '../../sdk'
import { BuildingPanel } from './BuildingPanel'
import { WayfinderSkeleton } from './WayfinderSkeleton'



export function WayfinderPanel() {

    const id = ConstellationSDK.useStore(state => state.view.search.id)

    const [, [relationships]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.getRelationships],
    )

    return (
        <>
            <h2
                className='flex h-[calc(var(--app-nav-height)+var(--surface-gap))] shrink-0 items-center
                    justify-center border-b font-title text-[18px] leading-none
                    bg-clip-padding [--stripe:var(--secondary)] dark:[--stripe:var(--dark-gray-0)]
                    bg-[repeating-linear-gradient(-45deg,var(--stripe)_0_8px,transparent_8px_16px)]'
            >
                WAYFINDER
            </h2>

            {relationships.isPending && <WayfinderSkeleton />}

            {relationships.isError && (
                <div className='p-4'>
                    <ErrorNotice error={relationships.error} />
                    <Button icon='refresh' onClick={() => void relationships.refetch()}>Retry</Button>
                </div>
            )}

            {/* Opening another search starts over. */}
            {relationships.data && (
                <PanelStack key={id} height='fill' className='min-h-0 flex-1'>
                    <BuildingPanel relationships={relationships.data} />
                </PanelStack>
            )}
        </>
    )
}
