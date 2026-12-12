import { z } from "zod"

/** The application database's tables, and every reference between them, as Postgres's catalog describes them. */
export namespace SchemaMap {

    /** As Postgres names it: `datasets.dataset`. */
    export const TableName = z.string().regex(/^[a-z_]+\.[a-z_]+$/)
    export type  TableName = z.infer<typeof TableName>

    export namespace Column {
        export const Schema = z.object({
            name:         z.string(),
            type:         z.string(),                   // its domain's name when it has one (`user_rid`), else Postgres's
            isPrimaryKey: z.boolean(),
            isNullable:   z.boolean(),
        })
    }
    export type Column = z.infer<typeof Column.Schema>

    export namespace Table {
        export const Schema = z.object({
            name:                TableName,
            schema:              z.string(),
            columns:             Column.Schema.array(),
            hasRowLevelSecurity: z.boolean(),
            isAudited:           z.boolean(),           // an audit trigger records changes to it
        })
    }
    export type Table = z.infer<typeof Table.Schema>

    export namespace Reference {

        /**
         * `foreign-key`: a foreign key. `subtype`: a table's `(rid, type)` key into `library.resource`, which makes
         * its rows library resources. `rid`: a column held to one RID type by a check or its domain, pointing at the
         * table whose rows have that type of RID, with no foreign key to that table.
         */
        export const Kind = z.enum(["foreign-key", "subtype", "rid"])
        export type  Kind = z.infer<typeof Kind>

        export const End = z.object({
            table:  TableName,
            column: z.string(),
        })
        export type  End = z.infer<typeof End>

        export const Schema = z.object({
            kind: Kind,
            from: End,
            to:   End,
        })
    }
    export type Reference = z.infer<typeof Reference.Schema>

    export const Schema = z.object({
        tables:     z.record(TableName, Table.Schema),
        references: Reference.Schema.array(),
    })
}
export type SchemaMap = z.infer<typeof SchemaMap.Schema>
