import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Job as JobD } from "../Job"

/** `/api/forge/jobs`. A job's runtime asks its data's owners, not Forge. */
export namespace Job {

    export namespace Get {
        export const Response = z.object({ job: JobD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export async function get(api: AxiosInstance, rid: JobD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/forge/jobs/${rid}`)
        return Get.Response.parse(data)
    }
}
