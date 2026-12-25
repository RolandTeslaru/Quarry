import { type Dataset, Forge, Foundations } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { RealtimeSDK } from '@/SDKs/RealtimeSDK/sdk'
import { AsyncEventQueueHandler } from '@/SDKs/RealtimeSDK/EventQueue'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ForgeSDKImpl } from '../sdk'

const PAGE_SIZE = 20

/** `ForgeSDK.actions.build` */
export class BuildActions extends ActionGroup<ForgeSDKImpl> {

    protected readonly log = log.withContext('Forge.Actions.Build')

    /** A page of builds, newest first: those older than `before`. */
    public async list(before?: Forge.Build.Rid): Promise<Forge.API.ListBuilds.Response> {
        return Forge.API.listBuilds(api, {
            before,
            limit: PAGE_SIZE,
        })
    }

    /** A page of one dataset's builds, newest first: those older than `before`. */
    public async listForDataset(
        datasetRid: Dataset.Rid,
        before?:    Forge.Build.Rid,
    ): Promise<Forge.API.ListBuilds.Response> {
        return Forge.API.listBuilds(api, {
            resourceRid: datasetRid,
            before,
            limit: PAGE_SIZE,
        })
    }

    /** One build, and its jobs. */
    public async get(rid: Forge.Build.Rid): Promise<Forge.API.GetBuild.Response> {
        const data = await Forge.API.getBuild(api, rid)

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
                await this.sdk.invalidate(this.sdk.query.build(rid))
        })

        const unsubscribe = RealtimeSDK.subscribeToChannel(
            Forge.Event.getChannel(rid),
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
            const { build } = await Forge.API.createBuild(api, {
                branch:           Foundations.MAIN_BRANCH,
                fallbackBranches: [],
                target:           { type: 'manual', resourceRids: [datasetRid] },
                forceBuild,
            })

            await this.sdk.invalidate(this.sdk.query.datasetBuilds(datasetRid))

            return build
        }
        catch (error) {
            this.log.error('start failed', describeError(error))
            NotificationSDK.toast.error("Couldn't start the build", { description: errorMessage(error) })

            throw error
        }
    }
}
