import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"



export namespace Mediaset {

    export type  Rid = Foundations.Rid<"mediasets", "mediaset">
    export const Rid = Foundations.Rid.generateSchema("mediasets", "mediaset")
    export const createRid = () => Foundations.Rid.create("mediasets", "mediaset")



    export namespace Configuration {

        export const Schema = z.discriminatedUnion("schemaType", [
            z.object({
                schemaType:    z.literal("multimodal"),
                primaryFormat: z.null(),
            }),
            z.object({
                schemaType:    z.literal("document"),
                primaryFormat: z.literal("pdf"),
            }),
            z.object({
                schemaType:    z.literal("image"),
                primaryFormat: z.enum(["jpg", "png", "gif", "webp", "bmp", "tif"]),
            }),
            z.object({
                schemaType:    z.literal("audio"),
                primaryFormat: z.enum(["mp3", "wav", "flac"]),
            }),
            z.object({
                schemaType:    z.literal("video"),
                primaryFormat: z.enum(["mp4", "mov", "mkv", "webm"]),
            }),
        ])
    }
    export type Configuration = z.infer<typeof Configuration.Schema>



    export const Schema = Resource.Base.extend({
        rid:       Rid,
        type:      z.literal("mediaset"),
        parentRid: Resource.Rid,
    }).and(Configuration.Schema)
}
export type Mediaset = z.infer<typeof Mediaset.Schema>
