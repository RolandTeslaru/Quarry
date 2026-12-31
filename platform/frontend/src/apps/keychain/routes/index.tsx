import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { KeychainIllustration } from '@quarry/standard-ui/icons'
import { Keychain } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { KeychainSDK } from '@/SDKs/KeychainSDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ErrorNotice } from '@/components/ErrorNotice'
import { CredentialTable } from '../components/CredentialTable'
import { CipherWheels } from '../components/CipherWheels'

export const Route = createFileRoute('/_shell/keychain/')({
    component: KeychainApp,
})

/** The Keychain app: every credential the user can see; create one, or edit its values. */
function KeychainApp() {
    // Here, not in the table: its search is in the toolbar.
    const credentials = DataListView.useList(Keychain.API.Credential.List.Request)

    const [templates, [templatesRequest]] = KeychainSDK.useWith(
        state => state.templates,
        query => [query.credential.listTemplates],
    )

    const fetching = useIsFetching({ queryKey: KeychainSDK.query.credentials.queryKey }) > 0

    function openEditor(credential: Keychain.Credential) {
        const template = templates[credential.templateId]

        if (!template)
            return

        KeychainSDK.dialogs.credential.openEditValues({ credential, template })
    }

    return (
        <Home.Root>
            <Home.Header artwork={<CipherWheels />}>
                <Home.Logo>
                    {/* The whole keychain — the app icon is one key. */}
                    <KeychainIllustration style={{ width: 72, height: 72 }} />
                </Home.Logo>
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Home.Toolbar>
                    <h2 className='type-section-title'>Credentials</h2>
                    <Button
                        variant='minimal'
                        icon='refresh'
                        aria-label='Refresh'
                        loading={fetching}
                        onClick={() => void KeychainSDK.invalidate(KeychainSDK.query.credentials)}
                    />
                    <Home.Actions>
                        <DataListView.Search list={credentials} placeholder='Search credentials…' className='w-56' />
                        <Button
                            intent='success'
                            icon='plus'
                            disabled={Object.keys(templates).length === 0}
                            onClick={() => KeychainSDK.dialogs.credential.openGallery()}
                        >
                            New credential
                        </Button>
                    </Home.Actions>
                </Home.Toolbar>

                <Home.Body>
                    <ErrorNotice error={templatesRequest.error} />

                    <CredentialTable list={credentials} templates={templates} onEdit={openEditor} />
                </Home.Body>
            </Home.Content>
        </Home.Root>
    )
}
