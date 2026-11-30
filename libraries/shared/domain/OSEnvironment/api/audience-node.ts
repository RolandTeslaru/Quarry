import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Node as NodeD } from "../Node"

/** Nodes only (`/api/os-environment/nodes/…`, the node token): registering and heartbeating. Mirrors node-http.controller. */
export namespace AudienceNode {

    /**
     * On every start: the node by its name, created the first time, its URL updated after. The same name gets the same
     * RID back, so its stable environs stay its own across restarts.
     */
    export namespace Register {
        export const Request = z.object({
            name: NodeD.Schema.shape.name,
            url:  NodeD.Schema.shape.url,
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ node: NodeD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /** Still up. A 404 means the service doesn't know the node any more: it registers again. */
    export namespace Heartbeat {
        export const Response = z.object({ node: NodeD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export async function register(api: AxiosInstance, req: Register.Request): Promise<Register.Response> {
        const { data } = await api.post("/api/os-environment/nodes/register", req)
        return Register.Response.parse(data)
    }

    export async function heartbeat(api: AxiosInstance, rid: NodeD.Rid): Promise<Heartbeat.Response> {
        const { data } = await api.post(`/api/os-environment/nodes/${rid}/heartbeat`)
        return Heartbeat.Response.parse(data)
    }
}
