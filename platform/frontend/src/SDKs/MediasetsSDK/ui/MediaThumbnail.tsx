import { useEffect, useRef, useState } from 'react'
import type { Mediaset } from '@quarry/shared/domain'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { MediasetsSDK } from '../sdk'
import { useObjectUrl } from './useObjectUrl'

interface Props {
    item:       Mediaset.Item
    size:       Mediaset.Thumbnail.Size
    page?:      Mediaset.Item.Page
    className?: string
}



export function MediaThumbnail({ item, size, page, className }: Props) {

    const ref = useRef<HTMLSpanElement>(null)
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))

        if (ref.current)
            observer.observe(ref.current)

        return () => observer.disconnect()
    }, [])

    return (
        <span ref={ref} className={cn('flex min-h-0 items-center justify-center', className)} aria-hidden>
            {visible && <Thumbnail key={item.rid} item={item} size={size} page={page} />}
        </span>
    )
}



function Thumbnail({ item, size, page }: Props) {

    const [, [request]] = MediasetsSDK.useWith(
        () => null,
        query => [query.item.getThumbnail(item.rid, size, page)],
    )

    const url = useObjectUrl(request.data)

    if (request.isPending || (request.data && !url))
        return <Skeleton className='h-full w-4/5' />

    if (!url)
        return <MediaFileIcon item={item} compact={size === 128} />

    return (
        <img
            src={url}
            alt=''
            draggable={false}
            className='max-h-full max-w-full object-contain shadow-sm ring-1 ring-border'
        />
    )
}



interface FileIconProps {
    item:     Mediaset.Item
    compact?: boolean
}



export function MediaFileIcon({ item, compact = false }: FileIconProps) {

    const mimeType = item.metadata.mimeType
    let icon: IconName = 'document'

    if (mimeType.startsWith('audio/'))
        icon = 'music'
    else if (mimeType.startsWith('video/'))
        icon = 'film'
    else if (mimeType.startsWith('image/'))
        icon = 'media'

    return (
        <span className='flex flex-col items-center gap-2 text-muted-foreground'>
            <Icon name={icon} size={compact ? 16 : 40} />
            {!compact && <span className='type-secondary uppercase'>{item.format}</span>}
        </span>
    )
}
