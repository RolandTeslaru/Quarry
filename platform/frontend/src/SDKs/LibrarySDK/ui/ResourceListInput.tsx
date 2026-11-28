import { Button } from '@quarry/standard-ui/foundations/button'
import type { Library } from '@quarry/shared/domain'
import { ResourceIcon } from '@/components/ResourceIcon'
import { LibrarySDK } from '../sdk'
import type { LibrarySelector } from '../dialogs/library-selector-dialog'

interface Props {
    /** The chosen resources, in the order they were added. */
    value:     Library.Resource.Rid[]
    onChange:  (rids: Library.Resource.Rid[]) => void
    /** What may be chosen — passed to the selector. */
    accept:    LibrarySelector.Accept | readonly LibrarySelector.Accept[]
    /** The add button's label: "Add dataset". */
    addLabel:  string
    disabled?: boolean
}

/**
 * A form field for choosing several Library resources: one row each, as its path, with a remove button; the add
 * button opens the Library selector for one more. A resource chosen twice is kept once.
 *
 *   <ResourceListInput value={rids} onChange={setRids} accept='dataset' addLabel='Add dataset' />
 */
export function ResourceListInput({ value, onChange, accept, addLabel, disabled }: Props) {
    function add() {
        LibrarySDK.dialogs.resource.openSelector({
            accept,
            onSelect: resource => {
                if (!value.includes(resource.rid))
                    onChange([...value, resource.rid])
            },
        })
    }

    function remove(rid: Library.Resource.Rid) {
        onChange(value.filter(chosen => chosen !== rid))
    }

    return (
        <div className='flex flex-col gap-1'>
            {value.map(rid => (
                <ResourceRow key={rid} rid={rid} disabled={disabled} onRemove={() => remove(rid)} />
            ))}

            <Button type='button' icon='plus' disabled={disabled} className='self-start' onClick={add}>
                {addLabel}
            </Button>
        </div>
    )
}

interface ResourceRowProps {
    rid:       Library.Resource.Rid
    disabled?: boolean
    onRemove:  () => void
}

/** One chosen resource as its path, root first: the ancestors muted, the resource itself in full. */
function ResourceRow({ rid, disabled, onRemove }: ResourceRowProps) {
    const [path] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, rid),
        query => [query.path(rid)],
    )

    const chosen = path.at(-1)

    return (
        <div className='flex h-8 items-center gap-2 rounded-md border px-2'>
            {chosen && <ResourceIcon type={chosen.type} />}

            <span className='min-w-0 flex-1 truncate type-body'>
                {path.map((resource, index) => (
                    <span key={resource.rid}>
                        {index > 0 && <span className='text-muted-foreground'> / </span>}
                        <span className={index === path.length - 1 ? 'text-foreground' : 'text-muted-foreground'}>
                            {resource.name}
                        </span>
                    </span>
                ))}
            </span>

            <Button
                type='button'
                variant='minimal'
                intent='danger'
                size='sm'
                icon='remove'
                aria-label='Remove'
                disabled={disabled}
                onClick={onRemove}
            />
        </div>
    )
}
