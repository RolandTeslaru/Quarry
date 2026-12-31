import type { Mediaset } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Copyable } from '@/components/Copyable'
import { Detail, Details } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { fileSize, number } from '@/utils/format'
import { MediasetsSDK } from '../sdk'
import { MediaThumbnail } from './MediaThumbnail'

interface Props {
    item:      Mediaset.Item
    onClose:   () => void
    onPreview: () => void
}



export function MediaItemDetails({ item, onClose, onPreview }: Props) {

    const [, [history]] = MediasetsSDK.useWith(
        () => null,
        query => [query.item.getHistory(item.mediasetRid, item.logicalPath)],
    )

    const items = history.data?.items ?? []

    function previewVersion(index: number) {
        MediasetsSDK.dialogs.item.openPreview({ items, index })
    }

    return (
        <>
            <div className='flex h-10 shrink-0 items-center gap-2 border-b px-3'>
                <h2 className='type-section-title flex-1'>Item details</h2>
                <Button variant='minimal' size='icon-sm' icon='cross' aria-label='Close item details' onClick={onClose} />
            </div>

            <section className='flex flex-col gap-4 p-4'>
                <h3 className='break-words font-medium'>{item.logicalPath}</h3>
                <div className='flex gap-2'>
                    <Button icon='eye-open' onClick={onPreview}>Preview</Button>
                    <Button icon='download' onClick={() => void MediasetsSDK.actions.item.download(item)}>
                        Download
                    </Button>
                </div>

                <Details className='grid-cols-[5.5rem_1fr]'>
                    <Detail label='Format'>{item.format.toUpperCase()}</Detail>
                    <Detail label='MIME type'><span className='break-all'>{item.metadata.mimeType}</span></Detail>
                    <Detail label='Size'>{fileSize(item.bytes)}</Detail>
                    <Detail label='Added in'>Version {number(item.sequence)}</Detail>
                    <Detail label='Item RID'><Copyable value={item.rid} what='Item RID' /></Detail>
                    <Detail label='Transaction'><Copyable value={item.transactionRid} what='Transaction RID' /></Detail>
                </Details>
            </section>

            <section className='flex flex-col gap-2 border-t p-4'>
                <h3 className='type-section-title'>File history</h3>

                {history.isPending && <Skeleton className='h-14 w-full' />}
                <ErrorNotice error={history.error} />

                {items.map((version, index) => (
                    <button
                        type='button'
                        key={version.rid}
                        className='flex cursor-pointer items-center gap-3 rounded-md p-2 text-left hover:bg-muted'
                        title={`Preview version ${version.sequence}`}
                        onClick={() => previewVersion(index)}
                    >
                        <MediaThumbnail item={version} size={128} className='size-10 shrink-0' />
                        <span className='flex min-w-0 flex-1 flex-col'>
                            <span className='type-body'>Version {number(version.sequence)}</span>
                            <span className='type-secondary'>{fileSize(version.bytes)}</span>
                        </span>
                        {version.rid === item.rid && <span className='type-secondary'>Selected</span>}
                    </button>
                ))}
            </section>
        </>
    )
}
