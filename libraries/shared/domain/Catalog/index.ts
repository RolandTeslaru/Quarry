import type { Resource } from "../Library/Resource"
import { Storage } from "../Storage"
import * as HeadMod        from "./Head"
import * as TransactionMod from "./Transaction"
import * as VersionMod     from "./Version"
import * as SweepMod       from "./sweep"

export namespace Catalog {

    export import Head        = HeadMod.Head
    export import Transaction = TransactionMod.Transaction
    export import Version     = VersionMod.Version
    export import Sweep       = SweepMod.Sweep

    export const getStorageRoot = (targetRid: Resource.Rid): string => `${targetRid}/`

    export const getStoragePrefix = (targetRid: Resource.Rid, transactionRid: Transaction.Rid): string =>
        `${getStorageRoot(targetRid)}${transactionRid}/`

    export const getStorageKey = (targetRid: Resource.Rid, transactionRid: Transaction.Rid, filename: string): Storage.File.Key =>
        Storage.File.Key.parse(`${getStoragePrefix(targetRid, transactionRid)}${filename}`)
}
