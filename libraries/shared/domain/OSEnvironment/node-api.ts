import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Environ } from "./Environ"

/**
 * A node's own HTTP surface (`<node url>/environs/…`): what the service calls on the node an environ lives on, with
 * the server's internal token. Nothing else calls a node.
 */
export namespace NodeAPI {

    /** The container, its files written and its setup run. Answers once it's ready for an exec: minutes, the first time. */
    export namespace CreateStable {
        export const Request = z.object({ spec: Environ.Stable.Spec.Schema })
        export type  Request = z.input<typeof Request>
    }

    export async function createStable(api: AxiosInstance, rid: Environ.Rid, req: CreateStable.Request): Promise<void> {
        await api.post(`/environs/${rid}`, req)
    }

    /** The container, its files written and its setup run, removed by Docker once its lifetime has passed. */
    export namespace CreateEphemeral {
        export const Request = z.object({ spec: Environ.Ephemeral.Spec.Schema })
        export type  Request = z.input<typeof Request>
    }

    export async function createEphemeral(api: AxiosInstance, rid: Environ.Rid, req: CreateEphemeral.Request): Promise<void> {
        await api.post(`/environs/ephemeral/${rid}`, req)
    }

    /** New limits for its container, running or stopped: applied in place, nothing rebuilt. */
    export namespace UpdateCompute {
        export const Request = z.object({ compute: Environ.Compute })
        export type  Request = z.infer<typeof Request>
    }

    export async function updateCompute(api: AxiosInstance, rid: Environ.Rid, req: UpdateCompute.Request): Promise<void> {
        await api.put(`/environs/${rid}/compute`, req)
    }

    export async function start(api: AxiosInstance, rid: Environ.Rid): Promise<void> {
        await api.post(`/environs/${rid}/start`)
    }

    export async function stop(api: AxiosInstance, rid: Environ.Rid): Promise<void> {
        await api.post(`/environs/${rid}/stop`)
    }

    export async function remove(api: AxiosInstance, rid: Environ.Rid): Promise<void> {
        await api.delete(`/environs/${rid}`)
    }

    // Waits as long as the process may run, and a minute more: the node answers with its own timeout first.
    export async function exec(api: AxiosInstance, rid: Environ.Rid, req: Environ.Exec.Request): Promise<Environ.Exec.Result> {
        const timeoutSeconds = req.timeoutSeconds ?? Environ.Exec.DEFAULT_TIMEOUT_SECONDS
        const { data } = await api.post(`/environs/${rid}/exec`, req, { timeout: (timeoutSeconds + 60) * 1000 })
        return Environ.Exec.Result.parse(data)
    }
}
