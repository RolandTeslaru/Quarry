import type { z } from 'zod'
import { Keychain, type Library } from '@quarry/shared/domain'
import { api } from '@/SDKs/api'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { KeychainSDKImpl } from '../sdk'

/** `KeychainSDK.actions.credential` */
export class CredentialActions extends ActionGroup<KeychainSDKImpl> {

    protected readonly log = log.withContext('Keychain.Actions.Credential')



    public list(
        request: z.input<typeof Keychain.API.Credential.List.Request>,
    ): Promise<Keychain.API.Credential.List.Response> {
        return Keychain.API.Credential.list(api, request)
    }



    public async get(rid: Keychain.Credential.Rid): Promise<Keychain.Credential> {
        const { credential } = await Keychain.API.Credential.get(api, rid)

        return credential
    }



    public async listTemplates(): Promise<Keychain.API.Credential.ListTemplates.Response> {
        const data = await Keychain.API.Credential.listTemplates(api)

        this.sdk.setState({ templates: data.templates })

        return data
    }



    public async create(request: Keychain.API.Credential.Create.Request): Promise<Keychain.Credential> {
        const { credential } = await Keychain.API.Credential.create(api, request)

        await this.sdk.invalidate(this.sdk.query.credentials)

        return credential
    }

    public reveal(rid: Keychain.Credential.Rid): Promise<Keychain.API.Credential.Reveal.Response> {
        return Keychain.API.Credential.reveal(api, rid)
    }

    public async update(rid: Keychain.Credential.Rid, values: Keychain.Credential.Values): Promise<void> {
        await Keychain.API.Credential.updateValues(api, rid, { values })
    }

    /** Through the Library, which refuses a name a sibling has (the dialog shows why); then in the list of credentials too. */
    public async rename(credential: Keychain.Credential, request: Library.API.Resource.Rename.Request): Promise<void> {
        await LibrarySDK.actions.resource.rename(credential, request)

        await this.sdk.invalidate(this.sdk.query.credentials)
    }

    /** Into the Library's trash, which reports how it went; then out of the list of credentials. */
    public async trash(credential: Keychain.Credential): Promise<void> {
        await LibrarySDK.actions.resource.trash(credential)

        await this.sdk.invalidate(this.sdk.query.credentials)
    }
}
