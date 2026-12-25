import { z } from "zod"
import { Foundations } from "../Foundations"

// A member of this workspace. Credentials are GoTrue's; having a row here is
// what makes someone a member.
export namespace User {

    /** `ri.identity.main.user.<GoTrue user id>` — wraps the `sub` of GoTrue's JWTs, one-to-one. */
    export type  Rid = Foundations.Rid<"identity", "user">
    export const Rid = Foundations.Rid.generateSchema("identity", "user")

    /** The user RID for a GoTrue user id (a JWT's `sub`). Throws if it isn't a UUID: a token could say anything. */
    export const fromAuthId = (authId: string): Rid =>
        Rid.parse(Foundations.Rid.create("identity", "user", authId as Foundations.Rid.Locator))

    export const WorkspaceRole = z.enum(["member", "admin"])
    export type  WorkspaceRole = z.infer<typeof WorkspaceRole>

    export const Schema = z.object({
        rid:           Rid,
        email:         z.email(),
        displayName:   z.string(),
        workspaceRole: WorkspaceRole,
        internal:      z.boolean(),                 // one of Quarry's own accounts (InternalUser), not a person
        createdAt:     z.coerce.date(),
        deactivatedAt: z.coerce.date().nullable(),
    })
}
export type User = z.infer<typeof User.Schema>
