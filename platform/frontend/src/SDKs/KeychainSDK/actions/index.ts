import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { KeychainSDKImpl } from '../sdk'
import { CredentialActions } from './credential'

/** `KeychainSDK.actions`: its groups, by what they act on. */
export class KeychainActions extends ActionGroup<KeychainSDKImpl> {

    protected readonly log = log.withContext('Keychain.Actions')

    public readonly credential = new CredentialActions(this.sdk)
}
