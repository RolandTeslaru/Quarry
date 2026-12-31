import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ConstellationSDK } from '../../sdk'

type Search = Ontology.Wayfinder.Search

interface Props {
    onOpen: (search: Search) => void
}



export function SavedSearchPopover({ onOpen }: Props) {

    const searches = ConstellationSDK.useStore(state => state.constellation!.searches)

    function handleRemove(search: Search) {
        ConstellationSDK.actions.graph.setSearches(searches.filter(item => item !== search))
    }

    return (
        <section className='p-2'>
            <h3 className='pb-1 type-column-header'>Saved searches</h3>

            {!searches.length && <p className='type-secondary py-2'>No searches saved in this graph.</p>}

            {searches.map(search => (
                <div key={search.name} className='flex items-center gap-1'>
                    <Button icon='path-search' variant='minimal' className='min-w-0 flex-1 justify-start'
                        onClick={() => onOpen(search)}
                    >
                        <span className='truncate'>{search.name}</span>
                    </Button>

                    <Button icon='cross' variant='minimal' aria-label={`Remove ${search.name}`}
                        onClick={() => handleRemove(search)}
                    />
                </div>
            ))}
        </section>
    )
}
