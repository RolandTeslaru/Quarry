import type { Graph } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { ConstellationSDK } from '../../../sdk'

interface Props {
    edgeId: Graph.Edge.Id
}



export function EdgeMenuItems({ edgeId }: Props) {
    return (
        <>
            <ContextMenu.Item onSelect={() => ConstellationSDK.actions.view.setDetails(edgeId)}>
                <Icon name='properties' />
                Show relationship
            </ContextMenu.Item>
            <ContextMenu.Item onSelect={() => ConstellationSDK.actions.graph.selectEndpoints(edgeId)}>
                <Icon name='multi-select' />
                Select both endpoints
            </ContextMenu.Item>
        </>
    )
}
