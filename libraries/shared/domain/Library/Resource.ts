import { z } from "zod"
import { Foundations } from "../Foundations"
import { User } from "../Identity/User"

// A file in the Library: anything with a RID, a name and a place in the tree.
// Library owns these shared fields; each owning service extends them.
export namespace Resource {

    /** Mirrors library.resource_type. */
    export const Type = z.enum([
        "project",
        "folder",
        "dataset",
        "mediaset",
        "source",
        "credential",
        "workspace",
        "lineage-exploration",
        "object-exploration",
        "constellation",
        "dossier",
        "object-type",
        "link-type",
        "action-type",
        "schedule",
    ])
    export type  Type = z.infer<typeof Type>

    export const CONTAINERS: readonly Type[] = ["project", "folder"]

    /** Any library resource's RID — what Gatekeeper accepts. */
    export type  Rid = Foundations.Rid<string, Type>
    export const Rid = Foundations.Rid.ofTypes(Type.options)

    /** A resource RID's type segment — the resource's type. */
    export const getType = (rid: Rid) => Foundations.Rid.parse(rid).type as Type

    /** The fields every resource has, whatever its type. Subtypes extend this. */
    /** An on/off switch that changes how a resource is treated: `hidden` leaves it out of listings unless asked for. */
    export const Flag = z.enum(["hidden"])
    export type  Flag = z.infer<typeof Flag>

    /** Every flag, on or off: what code reads (`resource.flags.hidden`). Stored as the list of those on. */
    export const Flags = z.object({
        hidden: z.boolean(),
    }) satisfies z.ZodType<Record<Flag, boolean>>
    export type  Flags = z.infer<typeof Flags>

    /** The flags that are on → every flag, on or off. */
    export const getFlags = (on: Flag[]): Flags => ({
        hidden: on.includes("hidden"),
    })

    /** Some flags → the ones on, as they're stored. */
    export const getFlagsOn = (flags: Partial<Flags>): Flag[] =>
        Flag.options.filter(flag => flags[flag])

    export const Base = z.object({
        rid:         Rid,
        type:        Type,
        name:        z.string(),
        description: z.string().nullable(),
        parentRid:   Rid.nullable(),
        flags:       Flags,
        createdBy:   User.Rid.nullable(),              // null = the system acted
        createdAt:   z.coerce.date(),
        updatedAt:   z.coerce.date(),
        trashedAt:   z.coerce.date().nullable(),
    })
    export type Base = z.infer<typeof Base>

    export const TreeEntry = z.object({
        rid:  Rid,
        type: Type,
        path: z.string(),
    })
    export type TreeEntry = z.infer<typeof TreeEntry>

    /** How long a trashed resource stays restorable before it's purged. */
    export const TRASH_RETENTION_DAYS = 30

    /** When a resource trashed at `trashedAt` is purged. */
    export const getPurgeAt = (trashedAt: Date): Date =>
        new Date(trashedAt.getTime() + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000)

    /** No slashes: names are path segments. */
    export const Name = z.string().trim().min(1).max(255).regex(/^[^/]+$/, "Names cannot contain '/'")

    export const Creation = z.object({
        parentRid:   Rid,
        name:        Name,
        description: Base.shape.description.default(null),
    })
    export type Creation = z.infer<typeof Creation>

    /** `/Project/folder/name` */
    export const Path = z.string()
        .regex(/^\/[^/]/, "A library path starts with '/' and a project")
        .transform(value => value as `/${string}`)
    export type Path = z.infer<typeof Path>

    /** A resource's library path from its path (root first, itself last): `/Project/folder/name`. */
    export const getPath = (path: readonly Pick<Base, "name">[]): Path =>
        `/${path.map(resource => resource.name).join("/")}`

    /** `/Project/folder/name` → its names, root first. */
    export const parsePath = (path: string): string[] =>
        path.split("/").filter(name => name.length > 0)



    export namespace Reference {

        export const generateSchema = <R extends Rid>(rid: z.ZodType<R, string>) =>
            z.union([rid, Path])

        export const Schema = generateSchema(Rid)

        export const isPath = (reference: Reference): reference is Path => reference.startsWith("/")
    }
    export type Reference<R extends Rid = Rid> = R | Path
}
