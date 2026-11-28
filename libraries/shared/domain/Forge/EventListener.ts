import { DurableEvent as CatalogDurableEvent } from "../Catalog/durable-event"
import { DurableEventListener } from "../Durable/EventListener"
import { DurableEvent as ForgeDurableEvent } from "./durable-event"

// The durable events Forge listens to (durable.event_listener, forge/001_initial.sql): what event-triggered schedules
// fire on.
export namespace EventListener {

    // A dataset has a new version: schedules triggered by its update fire.
    export const ScheduleDatasetUpdated = DurableEventListener.define({
        event: CatalogDurableEvent.DatasetUpdated,
        queue: "forge.schedule-dataset-updated",
    })

    // A job succeeded: schedules triggered by a build of what it wrote fire.
    export const ScheduleJobSucceeded = DurableEventListener.define({
        event: ForgeDurableEvent.JobSucceeded,
        queue: "forge.schedule-job-succeeded",
    })
}
