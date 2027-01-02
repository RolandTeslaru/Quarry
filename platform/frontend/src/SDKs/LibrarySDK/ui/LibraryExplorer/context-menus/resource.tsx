import { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '../../../sdk'
import { ResourceMenu } from '../../ResourceMenu'
import { useLibraryExplorer } from '../root'

interface Props {
    rid: Library.Resource.Rid
}



// What a card offers: opening it here, and what any resource does.
export function ResourceMenuItems({ rid }: Props) {

    const { setCwd, onItemClick, isItemDisabled = () => false } = useLibraryExplorer()

    const resource = LibrarySDK.useStore(state => state.resources[rid])

    if (!resource)
        return null

    let handleOpen: (() => void) | undefined

    if (Library.Resource.CONTAINERS.includes(resource.type))
        handleOpen = () => setCwd(rid)
    else if (onItemClick && !isItemDisabled(resource))
        handleOpen = () => onItemClick(resource)

    return <ResourceMenu.Items resource={resource} onOpen={handleOpen} />
}
