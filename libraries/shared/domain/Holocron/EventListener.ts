import { DurableEventListener } from "../Durable/EventListener"
import { DurableEvent as ForgeDurableEvent } from "../Forge/durable-event"

// The durable events Holocron listens to (durable.event_listener, holocron/001_initial.sql). It imports Forge, so Forge
// imports Holocron.ts, never this folder's index.
export namespace EventListener {

    // A recipe published or removed: an object type's latest merge recipe, published, runs its indexation.
    export const RecipeChanged = DurableEventListener.define({
        event: ForgeDurableEvent.RecipeChanged,
        queue: "holocron.recipe-changed",
    })

    // A job failed: the pipeline whose latest run it was, failed.
    export const JobFailed = DurableEventListener.define({
        event: ForgeDurableEvent.JobFailed,
        queue: "holocron.job-failed",
    })
}
