import { z } from "zod"
import { Realtime } from "../Realtime/Realtime"
import { ObjectType } from "../Ontology/ObjectType"
import { Pipeline as PipelineD } from "./Pipeline"

/** Live changes on one object type's indexation, for whoever can read the object type. */
export namespace Event {

    export const Channel = Realtime.Channel.brand("Holocron.Event.Channel")
    export type  Channel = z.infer<typeof Channel>

    const PREFIX = "holocron:object-type:"

    export const getChannel = (objectTypeRid: ObjectType.Rid) => `${PREFIX}${objectTypeRid}` as Channel

    /** The object type a channel is about, or null if it isn't one of these channels. */
    export const objectTypeOf = (channel: string): ObjectType.Rid | null => {
        if (!channel.startsWith(PREFIX))
            return null

        const rid = ObjectType.Rid.safeParse(channel.slice(PREFIX.length))

        return rid.success ? rid.data : null
    }

    export const Base = Realtime.Event.Base.extend({
        channel: Channel,
    })
    export type Base = z.infer<typeof Base>

    export namespace Pipeline {

        /** Its status changed — a run started, went live, failed or was canceled: the pipeline as it is now. */
        export namespace Updated {
            export const Schema = Base.extend({
                type:     z.literal("holocron:pipeline:updated"),
                pipeline: PipelineD.Schema,
            })
        }
        export type Updated = z.infer<typeof Updated.Schema>
    }

    export const Schema = z.discriminatedUnion("type", [
        Pipeline.Updated.Schema,
    ])

    /** `create("holocron:pipeline:updated", { pipeline })` — without its channel; the publisher adds it. */
    export const create = Realtime.Event.defineFactory(Schema)
}
export type Event = z.infer<typeof Event.Schema>
