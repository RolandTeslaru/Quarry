import { z } from "zod"
import { Catalog } from "../Catalog"
import { Storage } from "../Storage"
import type { Item } from "./Item"



export namespace Thumbnail {

    // The longest edge. The largest is for reading a page of text.
    export const Size = z.literal([128, 512, 1600])
    export type Size = z.infer<typeof Size>

    export const MIME_TYPE = "image/webp"

    export function getStorageKey(
        item: Pick<Item, "mediasetRid" | "rid">,
        size: Size,
        page: Item.Page = 1,
    ): Storage.File.Key {

        const root = Catalog.getStorageRoot(item.mediasetRid)
        const name = page === 1 ? `${size}` : `${size}-page-${page}`

        return Storage.File.Key.parse(`${root}thumbnails/${item.rid}/${name}.webp`)
    }
}
