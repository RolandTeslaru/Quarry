import * as DatasetMod from "./dataset"
import * as InternalMod from "./internal"
import * as TransactionMod from "./transaction"

/** Catalog's HTTP surface — mirrors catalog.controller. */
export namespace API {
    export import Dataset = DatasetMod.Dataset
    export import Transaction = TransactionMod.Transaction
    /** System-worker-only endpoints (`/api/internal/…`). */
    export import Internal = InternalMod.Internal
}
