import { useState, type MouseEvent, type ReactNode } from 'react'
import { Library } from '@quarry/shared/domain'
import { StackedContextMenu } from '@/components/StackedMenu'
import { ResourceMenuItems } from './resource'

interface Props {
    children: ReactNode
}



/**
 * Right-click on a card or a tree row (after PretzelGraph's LibraryContextMenu): one menu for
 * the whole area, aimed at the item under the pointer by its `data-library-rid`.
 */
export function LibraryContextMenu({ children }: Props) {

    const [rid, setRid] = useState<Library.Resource.Rid | null>(null)

    function aim(event: MouseEvent) {
        const element = (event.target as HTMLElement).closest<HTMLElement>('[data-library-rid]')

        // Nothing to act on between the items: no menu at all, rather than an empty one.
        if (!element) {
            event.preventDefault()

            return
        }

        setRid(Library.Resource.Rid.parse(element.dataset.libraryRid))
    }

    return (
        <StackedContextMenu onContextMenu={aim} items={rid && <ResourceMenuItems rid={rid} />}>
            <div className='contents'>{children}</div>
        </StackedContextMenu>
    )
}
