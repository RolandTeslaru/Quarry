import * as DatasetMod from "./dataset"
import * as TransactionMod from "./transaction"

/** Catalog's HTTP surface — mirrors catalog.controller. */
export namespace API {
    export import Dataset = DatasetMod.Dataset
    export import Transaction = TransactionMod.Transaction
}
