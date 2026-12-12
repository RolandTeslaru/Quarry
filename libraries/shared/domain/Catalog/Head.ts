import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Transaction } from "./Transaction"

export namespace Head {

    export const Schema = z.object({
        targetRid:    Resource.Rid,
        branch:       Foundations.Branch,
        lastSequence: Transaction.Sequence,
        createdAt:    z.coerce.date(),
    })
}
export type Head = z.infer<typeof Head.Schema>
