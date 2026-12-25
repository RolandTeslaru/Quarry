import { useEffect, useRef, useState } from 'react'
import { PDFiumWorkerClient, type PDFiumWorkerDocument } from '@hyzyla/pdfium/worker'
import wasm from '@hyzyla/pdfium/pdfium.wasm?url'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { ErrorNotice } from '@/components/ErrorNotice'

const LONG_EDGE_PIXELS = 2048



interface Props {
    file:        Blob
    initialPage: number
}



// Browsers without an embedded PDF viewer render only the current page.
export default function PdfPreview({ file, initialPage }: Props) {

    const [document, setDocument] = useState<PDFiumWorkerDocument>()
    const [pages, setPages]       = useState(0)
    const [index, setIndex]       = useState(initialPage - 1)
    const [error, setError]       = useState<unknown>()
    const [fitWidth, setFitWidth] = useState(false)
    const canvas = useRef<HTMLCanvasElement>(null)

    useEffect(() => {
        let cancelled = false
        let worker: PDFiumWorkerClient | undefined

        async function open() {
            const wasmUrl = new URL(wasm, location.href).href

            worker = await PDFiumWorkerClient.spawn({ wasmUrl })

            if (cancelled)
                return worker.destroy()

            const pdf   = await worker.loadDocument(new Uint8Array(await file.arrayBuffer()))
            const count = await pdf.getPageCount()

            if (!cancelled) {
                setPages(count)
                setDocument(pdf)
            }
        }

        void open().catch(error => {
            if (!cancelled)
                setError(error)
        })

        return () => {
            cancelled = true
            void worker?.destroy()
        }
    }, [file])

    useEffect(() => {
        if (!document)
            return

        let cancelled = false

        async function draw(pdf: PDFiumWorkerDocument) {

            const page = await pdf.getPage(index)

            try {
                const { originalWidth, originalHeight } = await page.getOriginalSize()

                const image = await page.render({
                    scale: LONG_EDGE_PIXELS / Math.max(originalWidth, originalHeight),
                })

                const element = canvas.current

                if (cancelled || !element)
                    return

                element.width  = image.width
                element.height = image.height

                const pixels = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)

                element.getContext('2d')?.putImageData(pixels, 0, 0)
            }
            finally {
                await page.close()
            }
        }

        void draw(document).catch(error => {
            if (!cancelled)
                setError(error)
        })

        return () => {
            cancelled = true
        }
    }, [document, index])

    if (error)
        return <ErrorNotice error={error} />

    if (!document)
        return <Spinner className='size-6' role='status' aria-label='Opening PDF' />

    return (
        <div className='surface-content flex size-full flex-col overflow-hidden rounded-md border'>
            <div className='surface-panel flex items-center justify-center gap-2 border-b py-1'>
                <Button
                    size='icon-sm'
                    variant='minimal'
                    icon='chevron-left'
                    aria-label='Previous page'
                    disabled={index === 0}
                    onClick={() => setIndex(index - 1)}
                />
                <span className='type-secondary tabular-nums'>Page {index + 1} of {pages}</span>
                <Button
                    size='icon-sm'
                    variant='minimal'
                    icon='chevron-right'
                    aria-label='Next page'
                    disabled={index + 1 === pages}
                    onClick={() => setIndex(index + 1)}
                />
                <Button
                    size='sm'
                    variant='minimal'
                    icon='zoom-to-fit'
                    onClick={() => setFitWidth(!fitWidth)}
                >
                    {fitWidth ? 'Fit page' : 'Fit width'}
                </Button>
            </div>
            <div key={index} className='min-h-0 flex-1 overflow-auto p-3'>
                <canvas
                    ref={canvas}
                    aria-label={`Page ${index + 1}`}
                    className={fitWidth ? 'mx-auto w-full shadow-sm' : 'mx-auto h-full max-w-full object-contain'}
                />
            </div>
        </div>
    )
}
