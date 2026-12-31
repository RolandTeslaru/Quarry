import { Link } from '@tanstack/react-router'
import type { Catalog, Mediaset } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { ErrorNotice } from '@/components/ErrorNotice'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { MediaGallery } from '@/SDKs/MediasetsSDK/ui/MediaGallery'
import { MediaItemDetails } from '@/SDKs/MediasetsSDK/ui/MediaItemDetails'
import { MediasetViewerSDK } from '@/SDKs/MediasetViewerSDK/sdk'
import { MediasetAbout } from './MediasetAbout'
import { MediasetNav } from './MediasetNav'
import { MediasetToolbar } from './MediasetToolbar'
import { useGallery } from './useGallery'

interface Props {
    rid:      Mediaset.Rid
    search:   string
    sequence: Catalog.Transaction.Sequence | undefined
}



export function MediasetApp({ rid, search, sequence }: Props) {

    const [aboutOpen, layout] = MediasetViewerSDK.useStore(state => [
        state.aboutOpen,
        state.layout,
    ])

    const [mediaset, [resource, latest, past]] = MediasetsSDK.useWith(
        state => state.mediasets[rid],
        query => [
            query.mediaset.get(rid),
            query.mediaset.getVersion(rid),
            ...(sequence === undefined ? [] : [query.mediaset.getVersion(rid, sequence)]),
        ],
    )

    const request   = past ?? latest
    const version   = request.data?.version
    const head      = latest.data?.version.sequence
    const canUpload = sequence === undefined
    const gallery   = useGallery(version, search)

    const { items, selection } = gallery

    if (!mediaset || head === undefined) {
        const error = resource.error ?? latest.error

        return (
            <App.Overlay>
                <App.Content className='p-4'>
                    {error ? <ErrorNotice error={error} /> : <Skeleton className='size-full' />}
                </App.Content>
            </App.Overlay>
        )
    }

    return (
        <App.Overlay onClickCapture={gallery.handleClickCapture}>
            <MediasetNav mediaset={mediaset} refreshing={latest.isFetching} canUpload={canUpload} />

            {aboutOpen && (
                <App.LeftSidebar className='w-80 max-xl:w-64'>
                    {version && <MediasetAbout mediaset={mediaset} version={version} />}
                </App.LeftSidebar>
            )}

            <App.Content className='overflow-hidden'>
                <MediasetToolbar head={head} count={items.length} />
                <ErrorNotice error={resource.error ?? request.error} />

                {request.isPending && <Skeleton className='m-5 h-48' aria-label='Loading version' />}

                {version?.items.length === 0 && (
                    <div className='flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center'>
                        <Icon name='media' size={40} className='text-muted-foreground' />
                        <h2 className='type-section-title'>No media yet</h2>
                        <p className='type-secondary'>Upload files to see them here.</p>
                        {canUpload && (
                            <Button icon='upload' onClick={() => MediasetsSDK.dialogs.mediaset.openUpload({ mediaset })}>
                                Upload media
                            </Button>
                        )}
                    </div>
                )}

                {version && items.length === 0 && version.items.length > 0 && (
                    <div className='flex flex-1 flex-col items-center justify-center gap-2'>
                        <p className='type-secondary'>No matching files</p>
                        <Button variant='minimal' asChild>
                            <Link to='/mediasets/$rid' params={{ rid }} search={{ version: sequence }}>
                                Clear search
                            </Link>
                        </Button>
                    </div>
                )}

                {version && items.length > 0 && (
                    <div key={version.sequence} className='min-h-0 flex-1 overflow-auto p-4'>
                        <MediaGallery
                            items={items}
                            layout={layout}
                            selected={selection?.rid}
                            onSelect={gallery.select}
                            onPreview={gallery.preview}
                        />
                    </div>
                )}
            </App.Content>

            {selection && (
                <App.RightSidebar className='flex flex-col max-xl:w-64'>
                    <MediaItemDetails
                        item={selection}
                        onClose={gallery.clearSelection}
                        onPreview={() => gallery.previewItem(selection)}
                    />
                </App.RightSidebar>
            )}
        </App.Overlay>
    )
}
