import { Forge } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { ForgeSDKImpl } from '../sdk'

/** `ForgeSDK.actions.schedule` */
export class ScheduleActions extends ActionGroup<ForgeSDKImpl> {

    protected readonly log = log.withContext('Forge.Actions.Schedule')

    /** A page of the live schedules the caller can see. */
    public list(request: Forge.API.Schedule.List.Request): Promise<Forge.API.Schedule.List.Response> {
        return Forge.API.Schedule.list(api, request)
    }

    public async get(rid: Forge.Schedule.Rid): Promise<Forge.Schedule> {
        const { schedule } = await Forge.API.Schedule.get(api, rid)

        return schedule
    }

    /** Made in a folder; its builds run as its creator. */
    public async create(request: Forge.API.Schedule.Create.Request): Promise<Forge.Schedule> {
        try {
            const { schedule } = await Forge.API.Schedule.create(api, request)

            await Promise.all([
                this.sdk.invalidate(this.sdk.query.schedules),
                LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(request.parentRid)),
            ])

            return schedule
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the schedule", { description: errorMessage(error) })

            throw error
        }
    }

    /** Its trigger, target and build options, as edited. Its name and place are the Library's. */
    public async replace(rid: Forge.Schedule.Rid, request: Forge.API.Schedule.Replace.Request): Promise<Forge.Schedule> {
        try {
            const { schedule } = await Forge.API.Schedule.replace(api, rid, request)

            await this.sdk.invalidate(this.sdk.query.schedules)

            return schedule
        }
        catch (error) {
            this.log.error('replace failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save the schedule", { description: errorMessage(error) })

            throw error
        }
    }

    /** No more firings until it's resumed. */
    public async pause(schedule: Forge.Schedule): Promise<void> {
        await this.change(schedule, 'pause', () => Forge.API.Schedule.pause(api, schedule.rid))

        NotificationSDK.toast.success(`Paused ${schedule.name}`)
    }

    public async resume(schedule: Forge.Schedule): Promise<void> {
        await this.change(schedule, 'resume', () => Forge.API.Schedule.resume(api, schedule.rid))

        NotificationSDK.toast.success(`Resumed ${schedule.name}`)
    }

    /** Fires it now, as the caller: its last firing says whether a build started. */
    public async run(schedule: Forge.Schedule): Promise<void> {
        const { lastFiring } = await this.change(schedule, 'run', () => Forge.API.Schedule.run(api, schedule.rid))

        await this.sdk.invalidate(this.sdk.query.builds)

        if (lastFiring?.outcome === 'failed')
            NotificationSDK.toast.error(`${schedule.name} started no build`, { description: lastFiring.message ?? undefined })
        else
            NotificationSDK.toast.success(`${schedule.name} started a build`)
    }

    /** Into the Library's trash, which reports how it went; then out of the list of schedules. */
    public async trash(schedule: Forge.Schedule): Promise<void> {
        await LibrarySDK.actions.resource.trash(schedule)
        await this.sdk.invalidate(this.sdk.query.schedules)
    }

    // Pausing, resuming or running it: the schedule as it is after, and the list refreshed.
    private async change(
        schedule: Forge.Schedule,
        verb:     'pause' | 'resume' | 'run',
        request:  () => Promise<Forge.API.Schedule.Change.Response>,
    ): Promise<Forge.Schedule> {
        try {
            const { schedule: changed } = await request()

            await this.sdk.invalidate(this.sdk.query.schedules)

            return changed
        }
        catch (error) {
            this.log.error(`${verb} failed`, describeError(error))
            NotificationSDK.toast.error(`Couldn't ${verb} ${schedule.name}`, { description: errorMessage(error) })

            throw error
        }
    }
}
