import { useEffect, useState } from 'react'
import { Foundations, type Mediaset } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { fileSize } from '@/utils/format'
import { MediasetsSDK } from '../sdk'
import { MediaPreview } from '../ui/MediaPreview'

interface PreviewArgs {
    items: Mediaset.Item[]
    index: number
    // Where the first file shown opens, for a PDF.
    page?: Mediaset.Item.Page
}



export function openPreviewDialog(args: PreviewArgs) {

    // A new gallery can open while the previous dialog is still animating out.
    const session = Foundations.uuidv7()

    DialogSDK.actions.push('preview-media', dialog => (
        <PreviewDialog key={session} {...args} dialog={dialog} />
    ))
}



function PreviewDialog({ items, index, page, dialog }: PreviewArgs & { dialog: DialogSDK.TemplateProps }) {

    const [current, setCurrent] = useState(index)
    const item = items[current]

    useEffect(() => {
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === 'ArrowLeft')
                setCurrent(value => Math.max(0, value - 1))

            if (event.key === 'ArrowRight')
                setCurrent(value => Math.min(items.length - 1, value + 1))
        }

        window.addEventListener('keydown', onKeyDown)

        return () => window.removeEventListener('keydown', onKeyDown)
    }, [items.length])

    return (
        <DialogSDK.Template {...dialog} className='h-[90dvh] w-[min(1200px,94vw)]'>
            <Dialog.Header className='flex-row items-center'>
                <Dialog.Title className='min-w-0 flex-1 truncate'>{item.logicalPath}</Dialog.Title>
                <Dialog.Cancel size='icon-sm' icon='cross' aria-label='Close preview' />
            </Dialog.Header>
            <Dialog.Description className='sr-only'>Preview the selected media item.</Dialog.Description>

            <Dialog.Body className='flex flex-1 items-center justify-center overflow-hidden'>
                <MediaPreview item={item} page={current === index ? page : undefined} />
            </Dialog.Body>

            <Dialog.Footer className='flex-row items-center justify-between sm:justify-between'>
                <span className='type-secondary'>{item.format.toUpperCase()} · {fileSize(item.bytes)}</span>
                <div className='flex items-center gap-2'>
                    <Button
                        variant='minimal'
                        icon='chevron-left'
                        aria-label='Previous file'
                        disabled={current === 0}
                        onClick={() => setCurrent(current - 1)}
                    />
                    <span className='type-secondary tabular-nums'>{current + 1} of {items.length}</span>
                    <Button
                        variant='minimal'
                        icon='chevron-right'
                        aria-label='Next file'
                        disabled={current === items.length - 1}
                        onClick={() => setCurrent(current + 1)}
                    />
                </div>
                <Button icon='download' onClick={() => void MediasetsSDK.actions.item.download(item)}>
                    Download
                </Button>
            </Dialog.Footer>
        </DialogSDK.Template>
    )
}
