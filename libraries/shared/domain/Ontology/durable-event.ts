import { z } from "zod"
import { Durable } from "../Durable"
import { ObjectType } from "./ObjectType"


export namespace DurableEvent {

    // One queue orders saves and retries. Holocron reads the current definition when it handles them.
    const ObjectTypeChange = z.object({
        objectTypeRid: ObjectType.Rid,
        before:        ObjectType.Schema.nullable(),
    })

    export const ObjectTypeCreated = Durable.Event.define({
        topic:   "ontology:object-type:created",
        payload: ObjectTypeChange,
    })

    export const ObjectTypeReplaced = Durable.Event.define({
        topic:   "ontology:object-type:replaced",
        payload: ObjectTypeChange,
    })

    export const ObjectTypeInitializationRetried = Durable.Event.define({
        topic:   "ontology:object-type:initialization-retried",
        payload: ObjectTypeChange,
    })

    export const LinkTypeChanged = Durable.Event.define({
        topic:   "ontology:link-type:changed",
        payload: z.object({
            objectTypeRids: ObjectType.Rid.array(),
        }),
    })
}
