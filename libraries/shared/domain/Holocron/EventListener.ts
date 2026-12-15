import { DurableEvent as DatasetDurableEvent } from "../Dataset/durable-event"
import { DurableEventListener } from "../Durable/EventListener"
import { DurableEvent as ForgeDurableEvent } from "../Forge/durable-event"
import { DurableEvent as OntologyDurableEvent } from "../Ontology/durable-event"

// The durable events Holocron listens to (durable.event_listener, holocron/001_initial.sql). It imports Forge, so Forge
// imports Holocron.ts, never this folder's index.
export namespace EventListener {

    // Creation, replacement and retry share this payload and queue (holocron/003_ontology_events.sql).
    export const ObjectTypeChanged = DurableEventListener.define({
        event: OntologyDurableEvent.ObjectTypeCreated,
        queue: "holocron.object-type-changed",
    })

    export const LinkTypeChanged = DurableEventListener.define({
        event: OntologyDurableEvent.LinkTypeChanged,
        queue: "holocron.link-type-changed",
    })

    // A recipe published or removed: an object type's latest merge recipe, published, runs its indexation.
    export const RecipeChanged = DurableEventListener.define({
        event: ForgeDurableEvent.RecipeChanged,
        queue: "holocron.recipe-changed",
    })

    // A dataset has a new version: an object type backed by it, indexed again.
    export const BackingDatasetUpdated = DurableEventListener.define({
        event: DatasetDurableEvent.DatasetUpdated,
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
