import { z } from "zod"
import { Catalog } from "../Catalog"
import { Storage } from "../Storage"
import type { Item } from "./Item"



export namespace Thumbnail {

    export const Size = z.literal([128, 512])
    export type Size = z.infer<typeof Size>

    export const MIME_TYPE = "image/webp"

    export function getStorageKey(item: Pick<Item, "mediasetRid" | "rid">, size: Size): Storage.File.Key {

        const root = Catalog.getStorageRoot(item.mediasetRid)

        return Storage.File.Key.parse(`${root}thumbnails/${item.rid}/${size}.webp`)
    }
}
