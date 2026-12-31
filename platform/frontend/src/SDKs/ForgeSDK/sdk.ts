import type { Dataset, Forge, Foundations } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { ForgeActions } from './actions'
import { _createForgeDialogs_, type _ForgeSDKDialogs } from './dialogs'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'

@SDK('Forge')
export class ForgeSDKImpl extends BaseSDK<ForgeSDK.State> {

    public readonly useStore: BaseSDK.Store<ForgeSDK.State> = createWithEqualityFn(
        immer<ForgeSDK.State>(() => ({
            buildJobs: {},
        })),
        shallow,
    )

    public readonly actions: ForgeSDK.Actions = new ForgeActions(this)

    public readonly dialogs: ForgeSDK.Dialogs = _createForgeDialogs_()

    public override readonly query = {
        /** Every list of builds: the key prefix to invalidate after a write. */
        builds: {
            queryKey: ['forge', 'builds'] as const,
        },

        build: {
            /** A page of the builds the user can see. The last page stays until the next one is in. */
            list: (request: Forge.API.Build.List.Request) => ({
                queryKey:        ['forge', 'builds', 'page', request] as const,
                queryFn:         () => this.actions.build.list(request),
                placeholderData: keepPreviousData,
            }),

            get: (rid: Forge.Build.Rid) => ({
                queryKey: ['forge', 'build', rid] as const,
                queryFn: () => this.actions.build.get(rid),
            }),
        },

        /** Every schedule query: the key prefix to invalidate after a write. */
        schedules: {
            queryKey: ['forge', 'schedules'] as const,
        },

        schedule: {
            /** A page of the schedules the user can see. The last page stays until the next one is in. */
            list: (request: Forge.API.Schedule.List.Request) => ({
                queryKey:        ['forge', 'schedules', 'page', request] as const,
                queryFn:         () => this.actions.schedule.list(request),
                placeholderData: keepPreviousData,
            }),

            /** One schedule; under the list's key, so a change to any refreshes it. */
            get: (rid: Forge.Schedule.Rid) => ({
                queryKey: ['forge', 'schedules', 'one', rid] as const,
                queryFn: () => this.actions.schedule.get(rid),
            }),
        },

        recipe: {
            /** What computes the dataset on main; null for a raw dataset. */
            getCurrent: (datasetRid: Dataset.Rid) => ({
                queryKey: ['forge', 'recipe', 'current', datasetRid] as const,
                queryFn: () => this.actions.recipe.getCurrent(datasetRid),
                staleTime: 0,
            }),

            /** Forge needs at least one dataset. Until a changed set is answered, the last answer stands. */
            getStaleness: (datasetRids: Dataset.Rid[], branch: Foundations.Branch) => ({
                queryKey: ['forge', 'staleness', branch, datasetRids] as const,
                queryFn: () => this.actions.recipe.getStaleness(datasetRids, branch),
                enabled: datasetRids.length > 0,
                placeholderData: keepPreviousData,
            }),
        },
    }

    public override cleanup(): void {
        this.setState({
            buildJobs: {},
        })
    }
}

export const ForgeSDK = SDK.get<ForgeSDKImpl>('Forge')

export namespace ForgeSDK {

    export type State = {
        buildJobs: Record<Forge.Build.Rid, Record<Forge.Job.Rid, Forge.Job>>
    }

    export type Actions = ForgeActions

    export type Dialogs = _ForgeSDKDialogs
}
