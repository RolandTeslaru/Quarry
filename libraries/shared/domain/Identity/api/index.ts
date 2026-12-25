import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { User as UserD } from "../User"
import { Group as GroupD } from "../Group"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort

/** Identity's HTTP surface — mirrors me.controller and users.controller. */
export namespace API {

    export namespace Me {
        export namespace Get {
            export const Response = z.object({ user: UserD.Schema })
            export type  Response = z.infer<typeof Response>
        }

        export async function get(api: AxiosInstance): Promise<Get.Response> {
            const { data } = await api.get("/api/me")
            return Get.Response.parse(data)
        }
    }

    export namespace Users {
        /** A page of the workspace's people, or of Quarry's own accounts: the Directory. */
        export namespace List {
            export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
                query:    z.string().trim().default(""),        // in their name or email
                sort:     Sort.generateSchema(["displayName", "email", "createdAt"])
                    .default({ by: "displayName", direction: "asc" }),
                internal: z.boolean().default(false),
            })
            export type  Request = z.infer<typeof Request>

            export const Response = z.object({
                users:      UserD.Schema.array(),
                nextOffset: Pagination.Offset.Next,
            })
            export type  Response = z.infer<typeof Response>
        }

        /** Every user: what puts a name to a RID, wherever one shows. */
        export namespace GetAll {
            export const Response = z.object({ users: UserD.Schema.array() })
            export type  Response = z.infer<typeof Response>
        }

        export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
            const { data } = await api.post("/api/users/list", req)
            return List.Response.parse(data)
        }

        export async function getAll(api: AxiosInstance): Promise<GetAll.Response> {
            const { data } = await api.get("/api/users")
            return GetAll.Response.parse(data)
        }
    }

    export namespace Groups {
        export namespace List {
            export const Response = z.object({ groups: GroupD.Schema.array() })
            export type  Response = z.infer<typeof Response>
        }

        export async function list(api: AxiosInstance): Promise<List.Response> {
            const { data } = await api.get("/api/groups")
            return List.Response.parse(data)
        }
    }
}
