import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource as ResourceD } from "../Resource"
import { Application } from "../../Platform/Application"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort

/** Operations that work on any library resource, whatever its type. */
export namespace Resource {

    /** A page of one type's resources, those whose name has `query`: what each app's own list asks. */
    export namespace List {
        export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
            query: z.string().trim().default(""),
            sort:  Sort.generateSchema(["name", "updatedAt"]).default({ by: "name", direction: "asc" }),
        })
        export type  Request = z.infer<typeof Request>
    }

    export namespace Get {
        export const Response = z.object({ resource: ResourceD.Base })
        export type  Response = z.infer<typeof Response>
    }

    /** The live ones the user can discover: the others are left out. */
    export namespace GetMany {
        export const Request = z.object({ rids: ResourceD.Rid.array().min(1) })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ resources: ResourceD.Base.array() })
        export type  Response = z.infer<typeof Response>
    }

    /** An app opening the resource's page (a project or folder in the Library): it, the open recorded (audit). */
    export namespace Open {
        /** Which app opened it — recorded with the open. */
        export const Request = z.object({ application: Application.Id })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ resource: ResourceD.Base })
        export type  Response = z.infer<typeof Response>
    }

    /** The live resource at a library path — `/Project/folder/name`, as transforms name their inputs. */
    export namespace GetByPath {
        export const Request = z.object({ path: ResourceD.Path })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ resource: ResourceD.Base })
        export type  Response = z.infer<typeof Response>
    }

    /** Root first, the resource itself last. */
    export namespace Path {
        export const Response = z.object({ path: ResourceD.Base.array() })
        export type  Response = z.infer<typeof Response>
    }

    /** What's directly in a folder or project. Nearly all of them fit in one page. */
    export namespace ListChildren {
        export const Request = Pagination.Offset.generateSchema({ limit: 500, max: 1000 }).extend({
            includeHidden: z.stringbool().default(false),       // for "Show hidden items"
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            children:   ResourceD.Base.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Rename {
        export const Request = z.object({ name: ResourceD.Name })
        export type  Request = z.infer<typeof Request>
    }

    export namespace Move {
        export const Request = z.object({ parentRid: ResourceD.Rid })
        export type  Request = z.infer<typeof Request>
    }

    /** The resources trashed themselves (not what's under them), newest first. */
    export namespace ListTrash {
        export const Request = Pagination.Offset.generateSchema({ limit: 500, max: 1000 })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            resources:  ResourceD.Base.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    /** Trashed resources, back where they were. */
    export namespace Restore {
        export const Request = z.object({ rids: ResourceD.Rid.array().min(1) })
        export type  Request = z.infer<typeof Request>
    }

    /** Trashed resources, deleted for good with everything under them. */
    export namespace Purge {
        export const Request = z.object({ rids: ResourceD.Rid.array().min(1) })
        export type  Request = z.infer<typeof Request>
    }

    /**
     * What trashing or purging these takes with it, and what it breaks: they and everything under them, by name; and
     * the live resources outside them that lineage feeds from them directly (a dataset built from one), by name.
     */
    export namespace Impact {
        export const Request = z.object({ rids: ResourceD.Rid.array().min(1) })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            resources: ResourceD.Base.array(),
            broken:    ResourceD.Base.array(),
        })
        export type  Response = z.infer<typeof Response>
    }

    export async function get(api: AxiosInstance, rid: ResourceD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/resources/${rid}`)
        return Get.Response.parse(data)
    }

    export async function getMany(api: AxiosInstance, req: GetMany.Request): Promise<GetMany.Response> {
        const { data } = await api.post("/api/resources/by-rid", req)
        return GetMany.Response.parse(data)
    }

    export async function open(api: AxiosInstance, rid: ResourceD.Rid, req: Open.Request): Promise<Open.Response> {
        const { data } = await api.post(`/api/resources/${rid}/open`, req)
        return Open.Response.parse(data)
    }

    export async function getByPath(api: AxiosInstance, req: GetByPath.Request): Promise<GetByPath.Response> {
        const { data } = await api.get("/api/resources/by-path", { params: req })
        return GetByPath.Response.parse(data)
    }

    export async function getPath(api: AxiosInstance, rid: ResourceD.Rid): Promise<Path.Response> {
        const { data } = await api.get(`/api/resources/${rid}/path`)
        return Path.Response.parse(data)
    }

    export async function listChildren(
        api: AxiosInstance,
        rid: ResourceD.Rid,
        req: Partial<ListChildren.Request> = {},
    ): Promise<ListChildren.Response> {
        const { data } = await api.get(`/api/resources/${rid}/children`, { params: req })
        return ListChildren.Response.parse(data)
    }

    /** Turns a flag on (`hidden`: out of listings). Write on the resource, as a rename. */
    export async function setFlag(api: AxiosInstance, rid: ResourceD.Rid, flag: ResourceD.Flag): Promise<void> {
        await api.put(`/api/resources/${rid}/flags/${flag}`)
    }

    export async function clearFlag(api: AxiosInstance, rid: ResourceD.Rid, flag: ResourceD.Flag): Promise<void> {
        await api.delete(`/api/resources/${rid}/flags/${flag}`)
    }

    export async function rename(api: AxiosInstance, rid: ResourceD.Rid, req: Rename.Request): Promise<void> {
        await api.patch(`/api/resources/${rid}/name`, req)
    }

    export async function move(api: AxiosInstance, rid: ResourceD.Rid, req: Move.Request): Promise<void> {
        await api.post(`/api/resources/${rid}/move`, req)
    }

    export async function trash(api: AxiosInstance, rid: ResourceD.Rid): Promise<void> {
        await api.post(`/api/resources/${rid}/trash`)
    }

    export async function listTrash(api: AxiosInstance, req: Partial<ListTrash.Request> = {}): Promise<ListTrash.Response> {
        const { data } = await api.get("/api/resources/trash", { params: req })
        return ListTrash.Response.parse(data)
    }

    export async function restore(api: AxiosInstance, req: Restore.Request): Promise<void> {
        await api.post("/api/resources/restore", req)
    }

    export async function purge(api: AxiosInstance, req: Purge.Request): Promise<void> {
        await api.post("/api/resources/purge", req)
    }

    export async function getImpact(api: AxiosInstance, req: Impact.Request): Promise<Impact.Response> {
        const { data } = await api.post("/api/resources/impact", req)
        return Impact.Response.parse(data)
    }
}
