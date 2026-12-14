import { z } from "zod"
import { Version as CatalogVersion } from "../Catalog/Version"
import { TabularSchema } from "./TabularSchema"

export namespace Version {

    export import File = CatalogVersion.File

    export const Schema = CatalogVersion.Schema.extend({
        schema: TabularSchema.Schema.nullable(),
    })
}
export type Version = z.infer<typeof Version.Schema>
