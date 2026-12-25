import type { Keychain } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { KeychainActions } from './actions'
import { _createKeychainDialogs_, type _KeychainSDKDialogs } from './dialogs'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'

const TEMPLATES_STALE_TIME = Infinity

@SDK('Keychain')
export class KeychainSDKImpl extends BaseSDK<KeychainSDK.State> {

    public readonly useStore: BaseSDK.Store<KeychainSDK.State> = createWithEqualityFn(
        immer<KeychainSDK.State>(() => ({
            templates: {},
        })),
        shallow,
    )

    public readonly actions: KeychainSDK.Actions = new KeychainActions(this)

    public readonly dialogs: KeychainSDK.Dialogs = _createKeychainDialogs_()

    public override readonly query = {
        /** Every list of credentials: the key prefix to invalidate after a write. */
        credentials: {
            queryKey: ['keychain', 'credentials'] as const,
        },

        /** A page of the credentials the user can see. The last page stays until the next one is in. */
        credentialPage: (request: Keychain.API.Credential.List.Request) => ({
            queryKey:        ['keychain', 'credentials', 'page', request] as const,
            queryFn:         () => this.actions.credential.list(request),
            placeholderData: keepPreviousData,
        }),

        /** Every credential of one template, by name: a source form's picker. */
        credentialsOf: (templateId: Keychain.Credential.Template.Id) => ({
            queryKey: ['keychain', 'credentials', 'of', templateId] as const,
            queryFn:  () => this.actions.credential.getAllOf(templateId),
        }),

        templates: {
            queryKey: ['keychain', 'templates'] as const,
            queryFn: () => this.actions.template.list(),
            staleTime: TEMPLATES_STALE_TIME,
        },
    }

    public override cleanup(): void {
        this.setState({
            templates: {},
        })
    }
}

export const KeychainSDK = SDK.get<KeychainSDKImpl>('Keychain')

export namespace KeychainSDK {

    export type State = {
        templates: Record<Keychain.Credential.Template.Id, Keychain.Credential.Template>
    }

    export type Actions = KeychainActions
    export type Dialogs = _KeychainSDKDialogs
}
