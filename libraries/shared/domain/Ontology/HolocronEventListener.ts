import { DurableEventListener } from "../Durable/EventListener"
import { DurableEvent as ForgeDurableEvent } from "../Forge/durable-event"

// The durable events Holocron listens to (durable.event_listener, holocron/001_initial.sql). Beside Holocron, not in
// it: Forge's recipes import Holocron, so Holocron importing Forge back would be a cycle.
export namespace HolocronEventListener {

    // A recipe published or removed: an object type's latest merge recipe, published, runs its indexation.
    export const RecipeChanged = DurableEventListener.define({
        event: ForgeDurableEvent.RecipeChanged,
        queue: "holocron.recipe-changed",
    })
}
