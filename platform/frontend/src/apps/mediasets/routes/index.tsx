import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Home } from '@/AppKit'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceTable } from '@/components/ResourceTable'
import { ContactSheet } from '../components/ContactSheet'

export const Route = createFileRoute('/_shell/mediasets/')({
    component: MediasetHome,
})



function MediasetHome() {

    const [, [mediasetsRequest]] = MediasetsSDK.useWith(
        () => null,
        query => [query.mediasets],
    )

    const mediasets = mediasetsRequest.data?.mediasets

    return (
        <Home.Root>
            <Home.Header artwork={<ContactSheet />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Home.Toolbar>
                    <Home.Actions>
                        <Button
                            intent='success'
                            icon='plus'
                            onClick={() => MediasetsSDK.dialogs.mediaset.openCreate()}
                        >
                            New mediaset
                        </Button>
                    </Home.Actions>
                </Home.Toolbar>

                <Home.Section title='Recently opened'>
                    <Home.Recents />
                </Home.Section>

                <Home.Section
                    title='All mediasets'
                    actions={
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh mediasets'
                            loading={mediasetsRequest.isFetching}
                            onClick={() => void mediasetsRequest.refetch()}
                        />
                    }
                >
                    <ErrorNotice error={mediasetsRequest.error} />

                    {mediasetsRequest.isPending && (
                        <Skeleton className='h-24 w-full' aria-label='Loading mediasets' />
                    )}

                    {mediasets?.length === 0 && (
                        <p className='type-secondary'>No mediasets yet.</p>
                    )}

                    {mediasets && mediasets.length > 0 && (
                        <ResourceTable resources={mediasets} />
                    )}
                </Home.Section>
            </Home.Content>
        </Home.Root>
    )
}
