import { lazy, Suspense } from 'react'
import type { Mediaset } from '@quarry/shared/domain'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { ErrorNotice } from '@/components/ErrorNotice'
import { MediasetsSDK } from '../sdk'
import { MediaFileIcon } from './MediaThumbnail'
import { useObjectUrl } from './useObjectUrl'

const PdfPreview = lazy(() => import('./PdfPreview'))



export function MediaPreview({ item }: { item: Mediaset.Item }) {

    const type = item.metadata.mimeType

    if (type.startsWith('image/') || type.startsWith('audio/') || type.startsWith('video/') || type === 'application/pdf')
        return <Original key={item.rid} item={item} />

    return (
        <div className='flex flex-col items-center gap-4'>
            <MediaFileIcon item={item} />
            <p className='type-secondary'>Download this file to open it in another application.</p>
        </div>
    )
}



function Original({ item }: { item: Mediaset.Item }) {

    const [, [request]] = MediasetsSDK.useWith(
        () => null,
        query => [query.original(item.rid)],
    )

    const type      = item.metadata.mimeType
    const renderPdf = type === 'application/pdf' && !navigator.pdfViewerEnabled
    const url       = useObjectUrl(renderPdf ? null : request.data)

    if (request.isError)
        return <ErrorNotice error={request.error} />

    if (renderPdf && request.data) {
        return (
            <Suspense fallback={<Spinner className='size-6' role='status' aria-label='Opening PDF' />}>
                <PdfPreview file={request.data} />
            </Suspense>
        )
    }

    if (!url)
        return <Spinner className='size-6' role='status' aria-label='Loading preview' />

    if (type.startsWith('image/'))
        return <img src={url} alt={item.logicalPath} className='max-h-full max-w-full object-contain' />

    if (type.startsWith('audio/'))
        return <audio controls src={url} className='w-full max-w-lg' aria-label={item.logicalPath} />

    if (type.startsWith('video/'))
        return <video controls src={url} className='max-h-full max-w-full' aria-label={item.logicalPath} />

    return <iframe title={item.logicalPath} src={url} className='size-full border-0' />
}
