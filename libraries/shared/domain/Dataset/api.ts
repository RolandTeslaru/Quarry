import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../Foundations"
import { Resource as ResourceD } from "../Library/Resource"
import { Application } from "../Platform/Application"
import { TabularSchema } from "./TabularSchema"
import { Transaction } from "../Catalog/Transaction"
import { Version } from "./Version"
import { View } from "./View"
import { Dataset as DatasetD } from "./Dataset"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort

export namespace API {

    /** Creating a dataset = writing into its parent folder. */
    export namespace Create {
        export const Request = z.object({
            parentRid:   ResourceD.Rid,
            name:        ResourceD.Name,
            description: z.string().nullable().default(null),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ dataset: DatasetD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /** The live datasets the caller can discover, across projects, a page at a time — the dataset app's home. */
    export namespace List {
        export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
            query: z.string().trim().default(""),       // in its name
            sort:  Sort.generateSchema(["name", "updatedAt"]).default({ by: "name", direction: "asc" }),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            datasets:   DatasetD.Schema.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Get {
        export const Response = z.object({ dataset: DatasetD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /** The dataset at a sequence on branch main, or at its latest (`latest`): its files and schema. Needs read. */
    export namespace GetVersion {
        export const Sequence = z.union([z.literal("latest"), z.coerce.number().int().positive().pipe(DatasetD.Sequence)])
        export type  Sequence = z.infer<typeof Sequence>

        export const Response = z.object({ version: Version.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /**
     * A CSV or Parquet file, stored as uploaded (Foundry's model): one transaction
     * holding the file, with a schema inferred from it — for CSV, its columns and
     * how to parse it. multipart/form-data; the fields come before `file`.
     */
    export namespace Upload {
        /** Into a new dataset (`POST /datasets/upload`) — named after the file unless `name` is given. Needs write on the parent. */
        export const NewFields = z.object({
            parentRid:   ResourceD.Rid,
            name:        ResourceD.Name.optional(),
            description: z.string().nullable().default(null),
        })
        export type  NewFields = z.infer<typeof NewFields>

        /**
         * Into an existing dataset (`POST /datasets/:rid/upload`). Snapshot replaces
         * its files and schema; append adds the file, which must match the schema.
         */
        export const Fields = z.object({ mode: z.enum(["snapshot", "append"]).default("snapshot") })
        export type  Fields = z.infer<typeof Fields>

        export const Response = z.object({ dataset: DatasetD.Schema, schema: TabularSchema.Schema.nullable() })   // null: raw files
        export type  Response = z.infer<typeof Response>
    }

    /** The first rows of the latest version, read with its schema. Needs read. */
    /**
     * A random sample of the latest version as a Parquet file, read with the dataset's
     * schema — what a transform preview runs on. The `X-Quarry-Sequence` header says
     * which version it came from.
     */
    export namespace Sample {
        export const Query = z.object({ rows: z.coerce.number().int().min(1).max(100_000).default(1000) })
        export type  Query = z.infer<typeof Query>
    }

    /** A page of rows from the latest or a selected version. Needs read. */
    export namespace Preview {

        export const Query = Pagination.Offset.generateSchema({ limit: 100, max: 1000 }).extend({
            sequence: z.coerce.number().int().positive().pipe(DatasetD.Sequence).optional(),
            columns:  TabularSchema.Column.shape.name.array().min(1).optional(),
        })
        export type  Query = z.infer<typeof Query>

        // A single query parameter arrives as a string, repeated ones as an array.
        export const HttpQuery = Query.extend({
            columns: z.preprocess(value => typeof value === "string" ? [value] : value, Query.shape.columns),
        })

        export const Response = z.object({
            schema: TabularSchema.Schema.nullable(),                 // null: nothing committed yet
            rows:   z.unknown().array().array(),                    // one array per row, in column order, JSON-safe
        })
        export type  Response = z.infer<typeof Response>
    }

    /**
     * The latest version's first rows read with a draft schema, nothing committed — trying a CSV option or a type
     * before saving it. 400 if the files don't read that way. Needs read.
     */
    export namespace PreviewWithSchema {
        export const Request = z.object({
            schema: TabularSchema.Schema,
            limit:  z.number().int().min(1).max(1000).default(50),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = Preview.Response
        export type  Response = z.infer<typeof Response>
    }

    /**
     * One file of the latest version, read on its own: a raw dataset has no schema to read its files as one table.
     * Parquet and CSV: the first rows, with the columns as DuckDB reads them. JSON: its text, the first
     * MAX_TEXT_CHARS of it. 404 if the version has no file at that path. Needs read.
     */
    export namespace PreviewFile {
        export const MAX_TEXT_CHARS = 1_000_000

        export const Query = z.object({
            path:  z.string().min(1),                               // the file's logical path in the version
            limit: z.coerce.number().int().min(1).max(1000).default(100),
        })
        export type  Query = z.infer<typeof Query>

        const Rows = {
            columns: TabularSchema.Column.array(),
            rows:    z.unknown().array().array(),                   // one array per row, in column order, JSON-safe
        }

        export const Response = z.discriminatedUnion("format", [
            z.object({ format: z.literal("parquet"), ...Rows }),
            z.object({ format: z.literal("csv"),     ...Rows }),
            z.object({ format: z.literal("json"),    text: z.string(), truncated: z.boolean() }),
        ])
        export type  Response = z.infer<typeof Response>
    }

    /** An app opening the dataset's page: the dataset and its latest version, the open recorded (audit). Rows aren't in it — the page reads its preview itself. Needs read. */
    export namespace Open {
        /** Which app opened it — recorded with the open. */
        export const Request = z.object({ application: Application.Id })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            dataset: DatasetD.Schema,
            version: Version.Schema,                    // the latest, on main
        })
        export type  Response = z.infer<typeof Response>
    }

    /** Sets the schema from the latest version on — apply one, fix an inferred type or a CSV option: a view, no new version. Needs write. */
    export namespace SetSchema {
        export const Request  = z.object({ schema: TabularSchema.Schema })
        export type  Request  = z.infer<typeof Request>
        export const Response = z.object({ sequence: DatasetD.Sequence })
        export type  Response = z.infer<typeof Response>
    }

    /**
     * A schema for the latest version's files, detected from the first of them — a CSV's dialect and columns, a JSON
     * file's fields — for Apply schema to start from. Nothing is saved. Needs read.
     */
    export namespace DetectSchema {
        export const Response = z.object({ schema: TabularSchema.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /** Takes the schema away from the latest version on: a view, no new version; the files read as raw files again. Needs write. */
    export namespace RemoveSchema {
        export const Response = z.object({ sequence: DatasetD.Sequence })
        export type  Response = z.infer<typeof Response>
    }

    /** The latest version's transaction: when, by whom and how it was written (`provenance`). Null before the first commit. Needs read. */
    export namespace GetLatestTransaction {
        export const Response = z.object({ transaction: Transaction.Schema.nullable() })
        export type  Response = z.infer<typeof Response>
    }

    /**
     * The dataset's transactions on main, newest first: open ones on top, then the committed ones, each with the files
     * it added; aborted ones are left out. A page at a time, with the views holding from that page's versions. Needs read.
     */
    export namespace GetHistory {
        export const Query = Pagination.Offset.generateSchema({ limit: 50 })
        export type  Query = z.infer<typeof Query>

        export const Entry = z.object({
            transaction: Transaction.Schema,
            addedFiles:  z.number().int().nonnegative(),
            addedBytes:  z.number().int().nonnegative(),
        })
        export type  Entry = z.infer<typeof Entry>

        export const Response = z.object({
            transactions: Entry.array(),
            views:        View.Schema.array(),                      // newest first
            nextOffset:   Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    /** Each column's nulls and distinct values over the whole latest version — a full read, so asked for on demand. Needs read. */
    export namespace GetColumnStats {
        export const Column = z.object({
            nullCount:     z.number().int().nonnegative(),
            distinctCount: z.number().int().nonnegative(),            // approximate: HyperLogLog
        })
        export type  Column = z.infer<typeof Column>

        export const Response = z.object({
            sequence: DatasetD.Sequence,
            rowCount: z.number().int().nonnegative(),
            columns:  z.record(z.string(), Column),                    // by column name
        })
        export type  Response = z.infer<typeof Response>
    }

    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/catalog/datasets/list", req)
        return List.Response.parse(data)
    }

    export async function create(api: AxiosInstance, req: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/catalog/datasets", req)
        return Create.Response.parse(data)
    }

    export async function get(api: AxiosInstance, rid: DatasetD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/catalog/datasets/${rid}`)
        return Get.Response.parse(data)
    }

    export async function open(api: AxiosInstance, rid: DatasetD.Rid, req: Open.Request): Promise<Open.Response> {
        const { data } = await api.post(`/api/catalog/datasets/${rid}/open`, req)
        return Open.Response.parse(data)
    }

    export async function getVersion(api: AxiosInstance, rid: DatasetD.Rid, sequence: GetVersion.Sequence = "latest"): Promise<GetVersion.Response> {
        const { data } = await api.get(`/api/catalog/datasets/${rid}/versions/${sequence}`)
        return GetVersion.Response.parse(data)
    }

    /** Uploads have no size cap, so no request timeout either (the client's default would cut large files off). */
    const UPLOAD_TIMEOUT_MS = 0

    export async function createFromFile(api: AxiosInstance, fields: z.input<typeof Upload.NewFields>, file: Blob, filename: string): Promise<Upload.Response> {
        const { data } = await api.post("/api/catalog/datasets/upload", formData(fields, file, filename), { timeout: UPLOAD_TIMEOUT_MS })
        return Upload.Response.parse(data)
    }

    export async function upload(api: AxiosInstance, rid: DatasetD.Rid, fields: z.input<typeof Upload.Fields>, file: Blob, filename: string): Promise<Upload.Response> {
        const { data } = await api.post(`/api/catalog/datasets/${rid}/upload`, formData(fields, file, filename), { timeout: UPLOAD_TIMEOUT_MS })
        return Upload.Response.parse(data)
    }

    export async function preview(api: AxiosInstance, rid: DatasetD.Rid, query: z.input<typeof Preview.Query> = {}): Promise<Preview.Response> {
        // Axios otherwise drops an empty selection and sends repeated names as columns[].
        const { data } = await api.get(`/api/catalog/datasets/${rid}/preview`, {
            params:           Preview.Query.parse(query),
            paramsSerializer: { indexes: null },
        })

        return Preview.Response.parse(data)
    }

    export async function previewWithSchema(api: AxiosInstance, rid: DatasetD.Rid, req: z.input<typeof PreviewWithSchema.Request>): Promise<PreviewWithSchema.Response> {
        const { data } = await api.post(`/api/catalog/datasets/${rid}/preview`, req)
        return PreviewWithSchema.Response.parse(data)
    }

    export async function previewFile(api: AxiosInstance, rid: DatasetD.Rid, query: z.input<typeof PreviewFile.Query>): Promise<PreviewFile.Response> {
        const { data } = await api.get(`/api/catalog/datasets/${rid}/files/preview`, { params: query })
        return PreviewFile.Response.parse(data)
    }

    export async function detectSchema(api: AxiosInstance, rid: DatasetD.Rid): Promise<DetectSchema.Response> {
        const { data } = await api.get(`/api/catalog/datasets/${rid}/schema/detected`)
        return DetectSchema.Response.parse(data)
    }

    export async function setSchema(api: AxiosInstance, rid: DatasetD.Rid, req: SetSchema.Request): Promise<SetSchema.Response> {
        const { data } = await api.put(`/api/catalog/datasets/${rid}/schema`, req)
        return SetSchema.Response.parse(data)
    }

    export async function removeSchema(api: AxiosInstance, rid: DatasetD.Rid): Promise<RemoveSchema.Response> {
        const { data } = await api.delete(`/api/catalog/datasets/${rid}/schema`)
        return RemoveSchema.Response.parse(data)
    }

    export async function getLatestTransaction(api: AxiosInstance, rid: DatasetD.Rid): Promise<GetLatestTransaction.Response> {
        const { data } = await api.get(`/api/catalog/datasets/${rid}/transactions/latest`)
        return GetLatestTransaction.Response.parse(data)
    }

    export async function getHistory(api: AxiosInstance, rid: DatasetD.Rid, query: z.input<typeof GetHistory.Query>): Promise<GetHistory.Response> {
        const { data } = await api.get(`/api/catalog/datasets/${rid}/history`, { params: query })
        return GetHistory.Response.parse(data)
    }

    export async function getColumnStats(api: AxiosInstance, rid: DatasetD.Rid): Promise<GetColumnStats.Response> {
        const { data } = await api.get(`/api/catalog/datasets/${rid}/column-stats`)
        return GetColumnStats.Response.parse(data)
    }



    /** Fields first, then the file — the server reads them in that order. */
    function formData(fields: Record<string, unknown>, file: Blob, filename: string): FormData {
        const form = new FormData()

        for (const [key, value] of Object.entries(fields))
            if (value !== undefined && value !== null)
                form.append(key, String(value))

        form.append("file", file, filename)

        return form
    }
}
