import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Branch, MAIN_BRANCH } from "../../Foundations/Branch"
import { Resource } from "../../Library/Resource"
import { Build as BuildD } from "../Build"
import { Job } from "../Job"
import { Recipe } from "../Recipe"
import { Schedule } from "../Schedule"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort

/** `/api/forge/builds`: starting builds, and following how they go. */
export namespace Build {

    /** A build and its jobs, by RID. */
    const WithJobs = z.object({
        build: BuildD.Schema,
        jobs:  z.record(Job.Rid, Job.Schema),
    })

    /** Resolves the target into jobs and opens their outputs' transactions; the jobs wait for a runner. */
    export namespace Create {
        export const Request = z.object({
            branch:           Branch.default(MAIN_BRANCH),
            fallbackBranches: Branch.array().default([]),
            target:           BuildD.Target,
            forceBuild:       z.boolean().default(false),
            failureStrategy:  BuildD.FailureStrategy.Schema.prefault({}),      // {} parsed: each field its default
        })
        export type  Request = z.infer<typeof Request>

        export const Response = WithJobs
        export type  Response = z.infer<typeof Response>
    }

    /** A page of the builds the caller can see, newest first. */
    export namespace List {
        export const Request = Pagination.Offset.generateSchema({ limit: 20, max: 200 }).extend({
            sort:         Sort.generateSchema(["createdAt", "status"]).default({ by: "createdAt", direction: "desc" }),
            statuses:     BuildD.Status.array().default([]),    // empty: any
            resourceRids: Resource.Rid.array().default([]),     // only those that build one of these; empty: any
            scheduleRid:  Schedule.Rid.optional(),              // only those it started
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            items:      BuildD.Schema.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    /** With what each job runs: the recipes the caller can see, so a job is named by what it writes. */
    export namespace Get {
        export const Response = WithJobs.extend({
            recipes: z.record(Recipe.Rid, Recipe.Schema),
        })
        export type  Response = z.infer<typeof Response>
    }

    /** Cancels a running build: unfinished jobs are canceled and their transactions aborted. */
    export namespace Cancel {
        export const Response = WithJobs
        export type  Response = z.infer<typeof Response>
    }

    export async function create(api: AxiosInstance, req: z.input<typeof Create.Request>): Promise<Create.Response> {
        const { data } = await api.post("/api/forge/builds", req)
        return Create.Response.parse(data)
    }

    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/forge/builds/list", req)
        return List.Response.parse(data)
    }

    export async function get(api: AxiosInstance, rid: BuildD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/forge/builds/${rid}`)
        return Get.Response.parse(data)
    }

    export async function cancel(api: AxiosInstance, rid: BuildD.Rid): Promise<Cancel.Response> {
        const { data } = await api.post(`/api/forge/builds/${rid}/cancel`)
        return Cancel.Response.parse(data)
    }
}
