import { z } from "zod"
import { Foundations } from "../Foundations"
import { Scope } from "../Gatekeeper/Scope"
import { User } from "./User"

export namespace AccessToken {

    export type  Rid = Foundations.Rid<"identity", "access-token">
    export const Rid = Foundations.Rid.generateSchema("identity", "access-token")
    export const createRid = () => Foundations.Rid.create("identity", "access-token")

    export const Schema = z.object({
        rid:        Rid,
        userRid:    User.Rid,
        name:       z.string(),
        prefix:     z.string(),
        scope:      Scope.Schema,
        createdAt:  z.coerce.date(),
        expiresAt:  z.coerce.date().nullable(),
        lastUsedAt: z.coerce.date().nullable(),
        revokedAt:  z.coerce.date().nullable(),
    })
}
export type AccessToken = z.infer<typeof AccessToken.Schema>
