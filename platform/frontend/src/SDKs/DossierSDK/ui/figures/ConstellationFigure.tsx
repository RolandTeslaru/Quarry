import { lazy, Suspense } from 'react'
import { isAxiosError } from 'axios'
import { mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Link } from '@tanstack/react-router'
import type { Dossier } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { Figure, MissingFigure } from './Figure'

const ConstellationView = lazy(() => import('@/SDKs/ConstellationSDK/ui/ConstellationView'))

export const ConstellationFigure = Node.create({
    name:      'constellationFigure',
    group:     'block',
    content:   'caption',
    isolating: true,

    addAttributes() {
        return {
            rid: {
                parseHTML:  element => element.getAttribute('data-rid'),
                renderHTML: ({ rid }) => ({ 'data-rid': rid }),
            },
        }
    },

    parseHTML() {
        return [{ tag: 'figure[data-constellation-figure]' }]
    },

    renderHTML({ HTMLAttributes }) {
        return ['figure', mergeAttributes({ 'data-constellation-figure': '' }, HTMLAttributes), 0]
    },

    addNodeView() {
        return ReactNodeViewRenderer(ConstellationFigureView)
    },
})



function ConstellationFigureView({ node, editor, getPos, selected }: NodeViewProps) {

    const { rid } = node.attrs as Dossier.Document.Figure.Constellation['attrs']

    const [, [request]] = ConstellationSDK.useWith(
        () => null,
        query => [query.constellation(rid)],
    )

    // Selected as a whole, to delete it.
    function select() {

        const position = getPos()

        if (editor.isEditable && position !== undefined)
            editor.commands.setNodeSelection(position)
    }

    const skeleton = <Skeleton className='h-104 w-full' aria-label='Loading figure' />

    return (
        <Figure selected={selected} onClick={select}>
            {request.isPending && skeleton}
            {request.isError && <MissingFigure failed={!isAxiosError(request.error) || request.error.response?.status !== 404} />}

            {request.data && (
                <Suspense fallback={skeleton}>
                    <ConstellationView
                        constellation={request.data.constellation}
                        className='h-104 w-full rounded border'
                    />
                    <Button
                        asChild
                        size='sm'
                        className='absolute top-2 left-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                    >
                        <Link to='/constellation/$rid' params={{ rid }}>Open</Link>
                    </Button>
                </Suspense>
            )}
        </Figure>
    )
}
