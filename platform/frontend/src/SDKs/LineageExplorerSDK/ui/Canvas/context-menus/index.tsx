import { useState, type MouseEvent, type ReactElement } from 'react'
import type { Graph } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { MenuContext } from '@/components/StackedMenu'
import { ConnectionMenuItems } from './connection'
import { NodeMenuItems } from './node'
import { PaneMenuItems } from './pane'

type Target =
    | { type: 'node' }
    | { type: 'connection'; id: Graph.Edge.Id }
    | { type: 'pane' }

interface Props {
    children: ReactElement
}



// The canvas's one menu, for whatever was right-clicked.
export function CanvasContextMenu({ children }: Props) {

    const [target, setTarget] = useState<Target>({ type: 'pane' })

    function handleContextMenu(event: MouseEvent) {

        const element    = event.target as Element
        const connection = element.closest<HTMLElement | SVGElement>('[data-connection]')

        // The box drawn around several nodes stands for all of them.
        if (element.closest('.react-flow__node, .react-flow__nodesselection'))
            setTarget({ type: 'node' })
        else if (connection)
            setTarget({ type: 'connection', id: connection.dataset.connection as Graph.Edge.Id })
        else
            setTarget({ type: 'pane' })
    }

    return (
        <ContextMenu.Root>
            <ContextMenu.Trigger asChild onContextMenu={handleContextMenu}>{children}</ContextMenu.Trigger>
            <ContextMenu.Content>
                <MenuContext value={ContextMenu}>
                    {target.type === 'node' && <NodeMenuItems />}
                    {target.type === 'connection' && <ConnectionMenuItems id={target.id} />}
                    {target.type === 'pane' && <PaneMenuItems />}
                </MenuContext>
            </ContextMenu.Content>
        </ContextMenu.Root>
    )
}
