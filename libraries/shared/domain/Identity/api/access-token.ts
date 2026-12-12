import { z } from "zod"
import type { AxiosInstance } from "axios"
import { AccessToken as Token } from "../AccessToken"

const path = "/api/me/access-tokens"



export namespace AccessToken {

    export namespace Create {

        export const Request = z.object({
            name:      z.string().trim().min(1),
            scope:     Token.Schema.shape.scope,
            expiresAt: Token.Schema.shape.expiresAt.optional(),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            accessToken: Token.Schema,
            token:       z.string(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace List {

        export const Response = z.object({
            accessTokens: Token.Schema.array(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Revoke {

        export const Response = z.object({
            accessToken: Token.Schema,
        })
        export type Response = z.infer<typeof Response>
    }



    export async function create(api: AxiosInstance, request: Create.Request): Promise<Create.Response> {
        const { data } = await api.post(path, request)

        return Create.Response.parse(data)
    }



    export async function list(api: AxiosInstance): Promise<List.Response> {
        const { data } = await api.get(path)

        return List.Response.parse(data)
    }



    export async function revoke(api: AxiosInstance, rid: Token.Rid): Promise<Revoke.Response> {
        const { data } = await api.post(`${path}/${rid}/revoke`)

        return Revoke.Response.parse(data)
    }
}
