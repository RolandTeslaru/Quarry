import { useState, type MouseEvent, type ReactElement } from 'react'
import type { Graph } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { EdgeMenuItems } from './edge'
import { NodeMenuItems } from './node'
import { PaneMenuItems } from './pane'

type Target =
    | { type: 'node' }
    | { type: 'edge'; id: Graph.Edge.Id }
    | { type: 'pane' }

interface Props {
    children: ReactElement
}



// The canvas's one menu, for whatever was right-clicked.
export function CanvasContextMenu({ children }: Props) {

    const [target, setTarget] = useState<Target>({ type: 'pane' })

    function handleContextMenu(event: MouseEvent) {

        const element = event.target as Element
        const edge    = element.closest<SVGElement>('.react-flow__edge')

        // The box drawn around several nodes stands for all of them.
        if (element.closest('.react-flow__node, .react-flow__nodesselection'))
            setTarget({ type: 'node' })
        else if (edge)
            setTarget({ type: 'edge', id: edge.dataset.id as Graph.Edge.Id })
        else
            setTarget({ type: 'pane' })
    }

    return (
        <ContextMenu.Root>
            <ContextMenu.Trigger asChild onContextMenu={handleContextMenu}>{children}</ContextMenu.Trigger>
            <ContextMenu.Content className='w-64'>
                {target.type === 'node' && <NodeMenuItems />}
                {target.type === 'edge' && <EdgeMenuItems edgeId={target.id} />}
                {target.type === 'pane' && <PaneMenuItems />}
            </ContextMenu.Content>
        </ContextMenu.Root>
    )
}
