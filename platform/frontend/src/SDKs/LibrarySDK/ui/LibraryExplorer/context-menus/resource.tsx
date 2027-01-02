import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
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

    const isContainer = Library.Resource.CONTAINERS.includes(resource.type)
    const canOpen     = isContainer || (onItemClick && !isItemDisabled(resource))

    function handleOpen() {
        if (isContainer)
            setCwd(rid)
        else if (onItemClick)
            onItemClick(resource)
    }

    return (
        <>
            {canOpen && (
                <ContextMenu.Item icon={<Icon name='folder-open' />} onSelect={handleOpen}>
                    Open here
                </ContextMenu.Item>
            )}
            <ResourceMenu.Items resource={resource} />
        </>
    )
}
