import type { Identity } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { BaseSDK } from '../core/BaseSDK'
import { IdentityActions } from './actions'

/** The workspace's people, as the frontend shows them — names behind the user RIDs on resources (query cache only). */
@SDK('Identity')
export class IdentitySDKImpl extends BaseSDK<IdentitySDK.State> {

    public readonly useStore: BaseSDK.Store<IdentitySDK.State> = createWithEqualityFn(
        immer<IdentitySDK.State>(() => ({})),
        shallow,
    )

    public readonly actions: IdentitySDK.Actions = new IdentityActions(this)

    public override readonly query = {
        users: {
            /** Every user in the workspace, by RID. */
            getAll: {
                queryKey: ['identity', 'users'] as const,
                queryFn: () => this.actions.getAll(),
                staleTime: 5 * 60_000,
            },

            /** A page of the workspace's people, or of Quarry's own accounts. The last page stays until the next one is in. */
            list: (request: Identity.API.Users.List.Request) => ({
                queryKey:        ['identity', 'users', 'page', request] as const,
                queryFn:         () => this.actions.list(request),
                placeholderData: keepPreviousData,
            }),
        },
    }

    /** Nothing of its own: users live in the query cache, cleared with it. */
    public override cleanup(): void {}
}

export const IdentitySDK = SDK.get<IdentitySDKImpl>('Identity')

export namespace IdentitySDK {

    export type State = Record<string, never>

    export type Actions = IdentityActions

    export type Users = Record<Identity.User.Rid, Identity.User>
}
