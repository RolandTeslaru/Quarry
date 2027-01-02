import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import type { Library, LineageExplorer, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Icon, isIconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { useTask } from '@/hooks/useTask'
import { DEFAULT_OBJECT_TYPE_UI, TYPE_ACCENTS } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { LineageExplorerSDK } from '../../sdk'
import type { LegendDefinition } from '../Legend/legends'

type Data = {
    resource: Library.Resource.Base
    /** Its colour in the legend. */
    tint:     ReturnType<LegendDefinition['getTint']>
    /** An object type's icon and colour. */
    ui?:      Ontology.ObjectType.Ui
}

export type NodeDriver = Node<Data, 'resource'>

const HANDLE = 'size-0! min-h-0! min-w-0! border-0! opacity-0'

// In the node's own text colour, whatever it's filled with.
const EXPAND = 'nodrag [--button-fg:currentColor] [--button-subtle:color-mix(in_srgb,currentColor_18%,transparent)]'



/** A resource's name on its legend colour, or an object type's under a header with its icon. A button on each side brings in its neighbours. */
export const ResourceNode = memo(function ResourceNode({ id, data, selected }: NodeProps<NodeDriver>) {

    const { resource, tint, ui } = data

    const isObjectType = resource.type === 'object-type'

    // The action reports its own failure; the task only drives the buttons' pending state.
    const [expandTask, withExpandTask] = useTask()

    const expand = withExpandTask((direction: LineageExplorer.Document.Direction) =>
        LineageExplorerSDK.actions.graph.expand(id as LineageExplorer.Graph.Node.Rid, [direction]),
    )

    return (
        <div
            className={cn(
                'relative max-w-80 min-w-32 rounded-sm border shadow-xs',
                isObjectType ? 'border-foreground bg-card text-card-foreground' : 'border-black/15',
            )}
            style={isObjectType ? undefined : getFill(tint)}
        >
            {/* No size: an edge ends at a handle's outer side, so a sized one leaves a gap before the border. */}
            <Handle type='target' position={Position.Left} className={HANDLE} />
            {isObjectType && <ObjectTypeHeader ui={ui ?? DEFAULT_OBJECT_TYPE_UI} />}
            <div className='flex items-center gap-1'>
                <Button
                    variant='minimal'
                    icon='chevron-left'
                    aria-label={`Expand what feeds ${resource.name}`}
                    className={EXPAND}
                    disabled={expandTask.pending}
                    onClick={() => expand('upstream')}
                />
                <p className='min-w-0 flex-1 truncate text-center text-xs font-semibold' title={resource.name}>
                    {resource.name}
                </p>
                <Button
                    variant='minimal'
                    icon='chevron-right'
                    aria-label={`Expand what ${resource.name} feeds`}
                    className={EXPAND}
                    disabled={expandTask.pending}
                    onClick={() => expand('downstream')}
                />
            </div>
            {/* The box React Flow draws around nodes selected by dragging, stronger: these nodes are solid. */}
            {selected && (
                <div className='pointer-events-none absolute -inset-2 rounded-lg border border-primary/70 bg-primary/15' />
            )}
            <Handle type='source' position={Position.Right} className={HANDLE} />
        </div>
    )
})



// The text's colour: dark on light themes and light on dark ones, so it stands out from the canvas in both.
function ObjectTypeHeader({ ui }: { ui: Ontology.ObjectType.Ui }) {

    const accent = TYPE_ACCENTS[ui.color] ?? TYPE_ACCENTS[DEFAULT_OBJECT_TYPE_UI.color]

    return (
        <div className={cn('flex h-6 items-center justify-center border-b-2 border-current bg-foreground', accent.inverse)}>
            <Icon name={isIconName(ui.icon) ? ui.icon : 'cube'} size={14} classic />
        </div>
    )
}



// White text on the darker fills, near-black on the lighter ones: whichever has the better contrast.
function getFill(tint: Data['tint']) {
    return {
        backgroundColor: `var(${tint})`,
        color:           `oklch(from var(${tint}) clamp(0.2, (0.62 - l) * 1000, 1) 0 0)`,
    }
}
