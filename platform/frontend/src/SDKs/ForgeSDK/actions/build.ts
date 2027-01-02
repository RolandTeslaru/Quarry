import { type Dataset, Forge, Foundations } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { RealtimeSDK } from '@/SDKs/RealtimeSDK/sdk'
import { AsyncEventQueueHandler } from '@/SDKs/RealtimeSDK/EventQueue'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ForgeSDKImpl } from '../sdk'

/** `ForgeSDK.actions.build` */
export class BuildActions extends ActionGroup<ForgeSDKImpl> {

    protected readonly log = log.withContext('Forge.Actions.Build')

    /** A page of builds: those that match its search and filters. */
    public list(request: Forge.API.Build.List.Request): Promise<Forge.API.Build.List.Response> {
        return Forge.API.Build.list(api, request)
    }

    /** One build, and its jobs. */
    public async get(rid: Forge.Build.Rid): Promise<Forge.API.Build.Get.Response> {
        const data = await Forge.API.Build.get(api, rid)

        this.sdk.setState(state => {
            state.buildJobs[rid] = data.jobs
        })

        return data
    }

    /**
     * Keeps the build's jobs live (queued, started, finished) until the returned function is called. A job that
     * finishes refetches the build: its own status changes then, and it has no event of its own.
     */
    public follow(rid: Forge.Build.Rid): () => void {
        const events = new AsyncEventQueueHandler<Forge.Event.Job.Updated>(async event => {
            const job = event.job

            this.sdk.setState(state => {
                state.buildJobs[rid] ??= {}
                state.buildJobs[rid][job.rid] = job
            })

            if (!Forge.Job.UNFINISHED.includes(job.status))
                await this.sdk.invalidate(this.sdk.query.build.get(rid))
        })

        const unsubscribe = RealtimeSDK.subscribeToChannels(
            [Forge.Event.getChannel(rid)],
            Forge.Event.Job.Updated.Schema,
            event => events.add(event),
        )

        return () => {
            unsubscribe()
            events.clear()
        }
    }

    /** Starts a build of the dataset on main: whatever its current recipe says — only if it's out of date, unless forced. */
    public async start(datasetRid: Dataset.Rid, forceBuild = false): Promise<Forge.Build> {
        try {
            const { build } = await Forge.API.Build.create(api, {
                branch:           Foundations.MAIN_BRANCH,
                fallbackBranches: [],
                target:           { type: 'manual', resourceRids: [datasetRid] },
                forceBuild,
            })

            await this.sdk.invalidate(this.sdk.query.builds)

            return build
        }
        catch (error) {
            this.log.error('start failed', describeError(error))
            NotificationSDK.toast.error("Couldn't start the build", { description: errorMessage(error) })

            throw error
        }
    }
}
