import type { MouseEventHandler, ReactNode } from 'react'
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react'
import { cn } from '@quarry/standard-ui/utils/cn'

interface Props {
    selected:   boolean
    // Dragged by its picture, for one that doesn't use the drag itself.
    draggable?: boolean
    onClick?:   MouseEventHandler
    children:   ReactNode
}



// What a figure shows, over the caption its author writes.
export function Figure({ selected, draggable, onClick, children }: Props) {
    return (
        <NodeViewWrapper as='figure' className='my-4 flex flex-col items-center gap-2'>
            <div
                contentEditable={false}
                data-drag-handle={draggable ? '' : undefined}
                className={cn(
                    // The page's spacing is for the author's paragraphs, not for what's drawn here.
                    'group relative flex w-full justify-center rounded [&_p+p]:mt-0!',
                    selected && 'ring-2 ring-primary/50',
                )}
                onClick={onClick}
            >
                {children}
            </div>

            <NodeViewContent className='w-full text-center text-sm text-muted-foreground' />
        </NodeViewWrapper>
    )
}



export function MissingFigure({ failed }: { failed: boolean }) {
    return (
        <p className='type-secondary w-full rounded bg-muted p-6 text-center'>
            {failed ? 'Couldn’t load this figure' : 'Unavailable. It was deleted, or you don’t have access to it.'}
        </p>
    )
}
