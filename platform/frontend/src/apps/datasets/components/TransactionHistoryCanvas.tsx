import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import {
    Background,
    Handle,
    MarkerType,
    Panel,
    Position,
    ReactFlow,
    ReactFlowProvider,
    useReactFlow,
    type Edge,
    type Node,
    type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Button } from '@quarry/standard-ui/foundations/button'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Catalog, Dataset } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { readTheme } from '@/routes/shell.layout/components/preferences'
import { number } from '@/utils/format'
import { datasetsApp } from '../definition'

interface Props {
    rid:      Dataset.Rid
    selected: Dataset.Sequence | undefined              // undefined: the latest
    onSelect: (sequence: Dataset.Sequence | undefined) => void
}

type VersionNode = Node<{
    sequence: Dataset.Sequence | null                   // null: open
    selected: boolean
}, 'version'>

const NODE_SIZE    = 44
const ICON_SIZE    = 30
const NODE_SPACING = 76
const TOP          = 32

// The text's colour: it reads on the canvas in both themes.
const ARROW_COLOUR = 'var(--foreground)'

// No size: an edge ends at a handle's outer side. Important beats React Flow's unlayered CSS.
const HANDLE_CLASS = 'size-0! min-h-0! min-w-0! border-0! opacity-0'


/**
 * The dataset's transactions as a chain on a canvas, newest at the top, each arrow pointing to the version that
 * followed: open ones first (nothing to read yet), then each version. Picking a version shows it in the preview; the
 * newest one is "latest", which follows new commits.
 */
export function TransactionHistoryCanvas(props: Props) {
    return (
        <ReactFlowProvider>
            <HistoryCanvas {...props} />
        </ReactFlowProvider>
    )
}


function HistoryCanvas({ rid, selected, onSelect }: Props) {
    const historyRequest = useInfiniteQuery(DatasetsSDK.query.history(rid))
    const container      = useRef<HTMLDivElement>(null)
    const reactFlow      = useReactFlow()

    const transactions = useMemo(
        () => historyRequest.data?.pages.flatMap(page => page.transactions.map(entry => entry.transaction)) ?? [],
        [historyRequest.data],
    )

    const latest = transactions.find(transaction => transaction.status === 'committed')?.sequence ?? null
    const shown  = selected ?? latest

    const nodes = useMemo(() => getNodes(transactions, shown), [transactions, shown])
    const edges = useMemo(() => getEdges(transactions), [transactions])

    // The chain in the middle of the panel, wherever it's scrolled to: once the canvas is ready, and on every resize.
    function centre() {
        const width = container.current?.clientWidth ?? 0
        const { y } = reactFlow.getViewport()

        void reactFlow.setViewport({ x: width / 2, y, zoom: 1 })
    }

    useLayoutEffect(() => {
        const element = container.current

        if (!element)
            return

        const observer = new ResizeObserver(centre)

        observer.observe(element)

        return () => observer.disconnect()
    }, [historyRequest.isPending])

    if (historyRequest.isPending)
        return <HistorySkeleton />

    if (historyRequest.isError) {
        return (
            <div className='flex flex-col gap-2 p-3'>
                <ErrorNotice error={historyRequest.error} />
                <Button onClick={() => void historyRequest.refetch()}>Try again</Button>
            </div>
        )
    }

    if (transactions.length === 0)
        return <NonIdealState icon='history' iconSize={28} description='No transactions yet' />

    function select(_event: unknown, node: VersionNode) {
        const { sequence } = node.data

        if (sequence === null)
            return

        onSelect(sequence === latest ? undefined : sequence)
    }

    return (
        <div ref={container} className='relative min-h-0 flex-1'>
            <ReactFlow<VersionNode>
                nodes={nodes}
                edges={edges}
                onNodeClick={select}
                onInit={centre}
                colorMode={readTheme()}
                defaultViewport={{ x: 0, y: 0, zoom: 1 }}
                {...canvasProps}
            >
                <Background />

                {historyRequest.hasNextPage && (
                    <Panel position='bottom-center'>
                        <Button loading={historyRequest.isFetchingNextPage} onClick={() => void historyRequest.fetchNextPage()}>
                            Load older versions
                        </Button>
                    </Panel>
                )}
            </ReactFlow>
        </div>
    )
}


// A version's box with its name beside it. The node is the box alone, so the chain centres on the boxes.
function VersionBox({ data }: NodeProps<VersionNode>) {
    const { sequence, selected } = data

    return (
        <div className={cn('relative', sequence !== null && 'cursor-pointer')}>
            <Handle type='target' position={Position.Bottom} isConnectable={false} className={HANDLE_CLASS} />

            {/* The app's tint on a solid ground, so the dots don't show through it. */}
            <div className='surface rounded-[4px]'>
                <div
                    className={cn(
                        'grid place-items-center rounded-[4px] border shadow-xs transition-shadow',
                        datasetsApp.glyph.tile,
                        selected ? 'border-primary ring-2 ring-primary/30' : 'border-foreground/20',
                        sequence === null && 'border-dashed opacity-50 grayscale',
                    )}
                    style={{ width: NODE_SIZE, height: NODE_SIZE }}
                >
                    <App.Glyph glyph={datasetsApp.glyph} size={ICON_SIZE} bare />
                </div>
            </div>

            <span
                className={cn(
                    'absolute top-1/2 left-full ml-2.5 -translate-y-1/2 whitespace-nowrap type-secondary text-foreground',
                    selected && 'font-medium',
                    sequence === null && 'text-muted-foreground',
                )}
            >
                {sequence === null ? 'Open' : `Version ${number(sequence)}`}
            </span>

            <Handle type='source' position={Position.Top} isConnectable={false} className={HANDLE_CLASS} />
        </div>
    )
}


function HistorySkeleton() {
    return (
        <div className='flex flex-col items-center gap-10 py-8' role='status' aria-label='Loading history'>
            <Skeleton className='size-10' />
            <Skeleton className='size-10' />
            <Skeleton className='size-10' />
        </div>
    )
}


// Module-level and frozen, so React Flow never sees a new object. A read-only chain: no dragging, selecting or
// zooming; the wheel scrolls it.
const canvasProps = Object.freeze({
    nodeTypes:          { version: memo(VersionBox) },
    nodesDraggable:     false,
    nodesConnectable:   false,
    elementsSelectable: false,
    edgesReconnectable: false,
    zoomOnScroll:       false,
    zoomOnPinch:        false,
    zoomOnDoubleClick:  false,
    panOnScroll:        true,
    preventScrolling:   true,
})



// One under the other, newest first, centred on x = 0.
function getNodes(transactions: Catalog.Transaction[], shown: Dataset.Sequence | null): VersionNode[] {
    return transactions.map((transaction, index) => ({
        id:       transaction.rid,
        type:     'version',
        position: { x: -NODE_SIZE / 2, y: TOP + index * NODE_SPACING },
        data:     {
            sequence: transaction.sequence,
            selected: transaction.sequence !== null && transaction.sequence === shown,
        },
    }))
}



// From each transaction up to the one after it.
function getEdges(transactions: Catalog.Transaction[]): Edge[] {
    return transactions.slice(1).map((older, index) => ({
        id:        `${older.rid}-${transactions[index].rid}`,
        source:    older.rid,
        target:    transactions[index].rid,
        type:      'straight',
        style:     { stroke: ARROW_COLOUR, strokeWidth: 1.25 },
        markerEnd: { type: MarkerType.ArrowClosed, color: ARROW_COLOUR, width: 16, height: 16 },
    }))
}
