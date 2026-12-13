import { z } from "zod"
import { Version as CatalogVersion } from "../Catalog/Version"
import { Item } from "./Item"



export namespace Version {

    export const Schema = CatalogVersion.Schema.omit({ files: true }).extend({
        items: Item.Schema.array(),
    })
}
export type Version = z.infer<typeof Version.Schema>
