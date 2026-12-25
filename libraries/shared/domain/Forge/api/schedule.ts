import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { Resource as ResourceAPI } from "../../Library/api/resource"
import { Build as BuildD } from "../Build"
import { Schedule as ScheduleD } from "../Schedule"

import Pagination = Foundations.Pagination

/** `/api/forge/schedules`: schedules as their owners and viewers see them. */
export namespace Schedule {

    /** What creating sets and replacing changes. Name, description and place are the Library's. */
    const Definition = z.object({
        trigger:         ScheduleD.Trigger.Schema,
        target:          BuildD.Target,
        forceBuild:      z.boolean().default(false),
        failureStrategy: BuildD.FailureStrategy.Schema.prefault({}),        // {} parsed: each field its default
    })

    const WithSchedule = z.object({ schedule: ScheduleD.Schema })

    /** Made in a folder; its builds run as its creator. */
    export namespace Create {
        export const Request = Definition.extend({
            parentRid:   Resource.Rid,
            name:        Resource.Name,
            description: z.string().nullable().default(null),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = WithSchedule
        export type  Response = z.infer<typeof Response>
    }

    /** A page of the live schedules the caller can see. */
    export namespace List {
        export const Request = ResourceAPI.List.Request.extend({
            resourceRid: Resource.Rid.optional(),       // those that build it, or fire on it
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            schedules:  ScheduleD.Schema.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Get {
        export const Response = WithSchedule
        export type  Response = z.infer<typeof Response>
    }

    export namespace Replace {
        export const Request = Definition
        export type  Request = z.infer<typeof Request>

        export const Response = WithSchedule
        export type  Response = z.infer<typeof Response>
    }

    /** Pausing, resuming and firing it now: the schedule as it is after. */
    export namespace Change {
        export const Response = WithSchedule
        export type  Response = z.infer<typeof Response>
    }

    export async function create(api: AxiosInstance, request: z.input<typeof Create.Request>): Promise<Create.Response> {
        const { data } = await api.post("/api/forge/schedules", request)
        return Create.Response.parse(data)
    }

    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/forge/schedules/list", req)
        return List.Response.parse(data)
    }

    export async function get(api: AxiosInstance, rid: ScheduleD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/forge/schedules/${rid}`)
        return Get.Response.parse(data)
    }

    export async function replace(api: AxiosInstance, rid: ScheduleD.Rid, request: z.input<typeof Replace.Request>): Promise<Replace.Response> {
        const { data } = await api.put(`/api/forge/schedules/${rid}`, request)
        return Replace.Response.parse(data)
    }

    export async function pause(api: AxiosInstance, rid: ScheduleD.Rid): Promise<Change.Response> {
        const { data } = await api.post(`/api/forge/schedules/${rid}/pause`)
        return Change.Response.parse(data)
    }

    export async function resume(api: AxiosInstance, rid: ScheduleD.Rid): Promise<Change.Response> {
        const { data } = await api.post(`/api/forge/schedules/${rid}/resume`)
        return Change.Response.parse(data)
    }

    export async function run(api: AxiosInstance, rid: ScheduleD.Rid): Promise<Change.Response> {
        const { data } = await api.post(`/api/forge/schedules/${rid}/run`)
        return Change.Response.parse(data)
    }
}
