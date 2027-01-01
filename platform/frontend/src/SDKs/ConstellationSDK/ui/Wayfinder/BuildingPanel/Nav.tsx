import { useState } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { ConstellationSDK } from '../../../sdk'

type Search = Ontology.Wayfinder.Search



export function Nav() {

    const name = ConstellationSDK.useStore(s => s.wayfinder.search.name)

    const { actions } = ConstellationSDK

    return (
        <div className='flex shrink-0 items-start gap-1 border-b p-2'>
            <Input size='sm' maxLength={100} aria-label='Search name'
                value={name}
                onChange={event => actions.wayfinder.rename(event.target.value)}
            />

            <Button variant='minimal' icon='floppy-disk' aria-label='Save search in graph'
                disabled={!name.trim()}
                onClick={actions.wayfinder.save}
            />

            <SavedSearchPopover />

            <Button variant='minimal' icon='plus' aria-label='New search' onClick={() => actions.wayfinder.open()} />
        </div>
    )
}



function SavedSearchPopover() {

    const searches = ConstellationSDK.useStore(s => s.document!.searches)

    const { actions } = ConstellationSDK

    const [open, setOpen] = useState(false)

    function handleSelect(search: Search) {
        setOpen(false)
        actions.wayfinder.open(search)
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <Button variant='minimal' endIcon='caret-down'>Saved</Button>
            </Popover.Trigger>

            <Popover.Content align='end' className='w-72 p-2'>
                <h3 className='pb-1 type-column-header'>Saved searches</h3>

                {!searches.length && <p className='type-secondary py-2'>No searches saved in this graph.</p>}

                {searches.map(search => (
                    <div key={search.name} className='flex items-center gap-1'>
                        <Button icon='path-search' variant='minimal' className='min-w-0 flex-1 justify-start'
                            onClick={() => handleSelect(search)}
                        >
                            <span className='truncate'>{search.name}</span>
                        </Button>

                        <Button icon='cross' variant='minimal' aria-label={`Remove ${search.name}`}
                            onClick={() => actions.wayfinder.removeSaved(search)}
                        />
                    </div>
                ))}
            </Popover.Content>
        </Popover.Root>
    )
}
