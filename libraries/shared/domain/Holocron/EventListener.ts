import { DurableEvent as CatalogDurableEvent } from "../Catalog/durable-event"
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

    // A dataset has a new version: an object type backed by it, indexed again.
    export const BackingDatasetUpdated = DurableEventListener.define({
        event: CatalogDurableEvent.DatasetUpdated,
        queue: "holocron.backing-dataset-updated",
    })

    // A job failed: the pipeline whose latest run it was, failed.
    export const JobFailed = DurableEventListener.define({
        event: ForgeDurableEvent.JobFailed,
        queue: "holocron.job-failed",
    })

    // A build was canceled: the pipeline whose latest run it was, failed, as canceled.
    export const BuildCanceled = DurableEventListener.define({
        event: ForgeDurableEvent.BuildCanceled,
        queue: "holocron.build-canceled",
    })
}
