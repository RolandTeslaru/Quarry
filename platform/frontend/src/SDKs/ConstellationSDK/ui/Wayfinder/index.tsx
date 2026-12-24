import { useState } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ConstellationSDK } from '../../sdk'
import { Builder } from './Builder'
import { SavedSearches } from './SavedSearches'
import { WayfinderSkeleton } from './WayfinderSkeleton'



export function WayfinderPanel() {

    const { id, search } = ConstellationSDK.useStore(state => state.view.search)

    const [listing, setListing] = useState(false)

    const [, [relationships]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.relationships],
    )

    function openSaved(saved: Ontology.Wayfinder.Search) {
        setListing(false)
        ConstellationSDK.actions.wayfinder.open(saved)
    }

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

            {relationships.data && (
                <Builder
                    key={id}
                    relationships={relationships.data}
                    search={search}
                >
                    <Popover.Root open={listing} onOpenChange={setListing}>
                        <Popover.Trigger asChild>
                            <Button variant='minimal' endIcon='caret-down'>Saved</Button>
                        </Popover.Trigger>
                        <Popover.Content align='end' className='w-72 p-0'>
                            <SavedSearches onOpen={openSaved} />
                        </Popover.Content>
                    </Popover.Root>
                    <Button variant='minimal' icon='plus' aria-label='New search' onClick={() => ConstellationSDK.actions.wayfinder.open()} />
                </Builder>
            )}
        </>
    )
}
