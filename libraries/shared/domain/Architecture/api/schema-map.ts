import { z } from "zod"
import type { AxiosInstance } from "axios"
import { SchemaMap as SchemaMapD } from "../SchemaMap"

export namespace SchemaMap {

    /** The whole map, read from the database now. Workspace admins only. */
    export namespace Get {
        export const Response = z.object({ schemaMap: SchemaMapD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export async function get(api: AxiosInstance): Promise<Get.Response> {
        const { data } = await api.get("/api/architecture/schema-map")
        return Get.Response.parse(data)
    }
}
