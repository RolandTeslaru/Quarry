import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Application } from "../../Platform/Application"
import { AccessEvent as AccessEventD } from "../AccessEvent"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort

/** Recents, and — for admins — the log. Opens are recorded by each resource's own open endpoint. */
export namespace AccessEvent {

    /** A page of what the caller opened in one app, each resource once — only what they can still see. */
    export namespace Recents {
        export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
            application: Application.Id,
            query:       z.string().trim().default(""),         // in the resource's name
            sort:        Sort.generateSchema(["openedAt", "name"]).default({ by: "openedAt", direction: "desc" }),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            recents:    AccessEventD.Recent.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    /** Admins only: events, filtered, newest first; page with `before` (the last id seen). */
    export namespace List {
        const Id = z.coerce.number().int()

        export const Request = Pagination.Cursor.generateSchema(Id, { limit: 100, max: 500 }).extend({
            resourceRid: z.string().optional(),
            userRid:     z.string().optional(),
            action:      AccessEventD.Action.optional(),
            from:        z.coerce.date().optional(),
            to:          z.coerce.date().optional(),
        })
        export type  Request = z.input<typeof Request>

        export const Response = z.object({ events: AccessEventD.Schema.array() })
        export type  Response = z.infer<typeof Response>
    }

    export async function recents(api: AxiosInstance, req: z.input<typeof Recents.Request>): Promise<Recents.Response> {
        const { data } = await api.post("/api/audit/recents/list", req)
        return Recents.Response.parse(data)
    }

    export async function list(api: AxiosInstance, req: List.Request = {}): Promise<List.Response> {
        const { data } = await api.get("/api/audit/events", { params: req })
        return List.Response.parse(data)
    }
}
