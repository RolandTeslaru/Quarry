import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Home } from '@/AppKit'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceTable } from '@/components/ResourceTable'

export const Route = createFileRoute('/_shell/dossier/')({
    component: DossierHome,
})



function DossierHome() {

    const [, [dossiersRequest]] = DossierSDK.useWith(
        () => null,
        query => [query.dossiers],
    )

    const dossiers = dossiersRequest.data?.dossiers

    return (
        <Home.Root>
            <Home.Header>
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
                            onClick={() => DossierSDK.dialogs.dossier.openCreate()}
                        >
                            New dossier
                        </Button>
                    </Home.Actions>
                </Home.Toolbar>

                <Home.Section title='Recently opened'>
                    <Home.Recents />
                </Home.Section>

                <Home.Section
                    title='All dossiers'
                    actions={
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh dossiers'
                            loading={dossiersRequest.isFetching}
                            onClick={() => void dossiersRequest.refetch()}
                        />
                    }
                >
                    <ErrorNotice error={dossiersRequest.error} />

                    {dossiersRequest.isPending && (
                        <Skeleton className='h-24 w-full' aria-label='Loading dossiers' />
                    )}

                    {dossiers?.length === 0 && (
                        <p className='type-secondary'>No dossiers yet.</p>
                    )}

                    {dossiers && dossiers.length > 0 && (
                        <ResourceTable resources={dossiers} />
                    )}
                </Home.Section>
            </Home.Content>
        </Home.Root>
    )
}
