import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { App } from '@/AppKit'
import { ArchitectureSDK } from '@/SDKs/ArchitectureSDK/sdk'
import { SchemaList } from '@/SDKs/ArchitectureSDK/ui/SchemaList'
import { SchemaMapCanvas } from '@/SDKs/ArchitectureSDK/ui/SchemaMap'
import { SchemaMapToolbar } from '@/SDKs/ArchitectureSDK/ui/Toolbar'
import { ErrorNotice } from '@/components/ErrorNotice'
import { architectureApp } from '../definition'

export const Route = createFileRoute('/_shell/architecture/')({
    component: ArchitectureHome,
})

/** Architecture's home: the database's schema map, read from it on each visit. */
function ArchitectureHome() {
    const [, [schemaMapRequest]] = ArchitectureSDK.useWith(() => null, query => [query.schemaMap.get])

    const schemaMap = schemaMapRequest.data?.schemaMap

    return (
        <>
            <App.Background>
                {schemaMap && <SchemaMapCanvas schemaMap={schemaMap} />}

                {schemaMapRequest.isPending && (
                    <div className='absolute inset-0 grid place-items-center'>
                        <Spinner className='size-6' role='status' aria-label='Loading' />
                    </div>
                )}
            </App.Background>

            <App.Float.Overlay>
                <App.Float.Nav>
                    <App.Float.Nav.Start>
                        <App.Float.Nav.Icon glyph={architectureApp.glyph} />
                        <App.Float.Nav.Rows>
                            <App.Float.Nav.Title>Schema map</App.Float.Nav.Title>
                        </App.Float.Nav.Rows>
                    </App.Float.Nav.Start>

                    <App.Float.Nav.End>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Read the schema again'
                            loading={schemaMapRequest.isFetching}
                            onClick={() => void schemaMapRequest.refetch()}
                        />
                    </App.Float.Nav.End>
                </App.Float.Nav>

                <SchemaMapToolbar />

                <ErrorNotice error={schemaMapRequest.error} />

                {schemaMap && <SchemaList schemaMap={schemaMap} />}
            </App.Float.Overlay>
        </>
    )
}
