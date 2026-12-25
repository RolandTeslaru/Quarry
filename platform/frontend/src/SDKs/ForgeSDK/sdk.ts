import type { Dataset, Forge, Foundations } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { ForgeActions } from './actions'
import { _createForgeDialogs_, type _ForgeSDKDialogs } from './dialogs'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'

/** How often a dataset's builds are checked while they're on screen: a build's own events are per build. */
const DATASET_BUILDS_REFRESH_MS = 30_000

type BuildPage = { pageParam: Forge.Build.Rid | undefined }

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
        /** Newest first, a page at a time. */
        builds: {
            queryKey:         ['forge', 'builds'] as const,
            queryFn:          ({ pageParam }: BuildPage) => this.actions.build.list(pageParam),
            initialPageParam: undefined,
            getNextPageParam: (page: Forge.API.ListBuilds.Response) => page.nextBefore,
        },

        datasetBuilds: (datasetRid: Dataset.Rid) => ({
            queryKey:         ['forge', 'builds', datasetRid] as const,
            queryFn:          ({ pageParam }: BuildPage) => this.actions.build.listForDataset(datasetRid, pageParam),
            initialPageParam: undefined,
            getNextPageParam: (page: Forge.API.ListBuilds.Response) => page.nextBefore,
            refetchInterval:  DATASET_BUILDS_REFRESH_MS,
        }),

        /** Every schedule the caller can see, by name. */
        schedules: {
            queryKey: ['forge', 'schedules'] as const,
            queryFn: () => this.actions.schedule.list(),
        },

        /** One schedule; under the list's key, so a change to any refreshes it. */
        schedule: (rid: Forge.Schedule.Rid) => ({
            queryKey: ['forge', 'schedules', 'one', rid] as const,
            queryFn: () => this.actions.schedule.get(rid),
        }),

        build: (rid: Forge.Build.Rid) => ({
            queryKey: ['forge', 'build', rid] as const,
            queryFn: () => this.actions.build.get(rid),
        }),

        /** What computes the dataset on main; null for a raw dataset. */
        currentRecipe: (datasetRid: Dataset.Rid) => ({
            queryKey: ['forge', 'recipe', 'current', datasetRid] as const,
            queryFn: () => this.actions.recipe.getCurrent(datasetRid),
            staleTime: 0,
        }),

        /** Forge needs at least one dataset. Until a changed set is answered, the last answer stands. */
        staleness: (datasetRids: Dataset.Rid[], branch: Foundations.Branch) => ({
            queryKey: ['forge', 'staleness', branch, datasetRids] as const,
            queryFn: () => this.actions.staleness.get(datasetRids, branch),
            enabled: datasetRids.length > 0,
            placeholderData: keepPreviousData,
        }),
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
