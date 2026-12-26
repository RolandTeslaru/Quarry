import type { Graph } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { LineageExplorerSDK } from '../../../sdk'

interface Props {
    id: Graph.Edge.Id
}



export function ConnectionMenuItems({ id }: Props) {

    const { graph } = LineageExplorerSDK.actions

    return (
        <>
            <ContextMenu.Item onSelect={() => graph.selectEnds(id)}>
                <Icon name='multi-select' />
                Select both ends
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item onSelect={() => graph.removeConnection(id)}>
                <Icon name='trash' />
                Remove
            </ContextMenu.Item>
        </>
    )
}
