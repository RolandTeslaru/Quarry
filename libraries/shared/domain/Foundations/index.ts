import * as RidMod   from "./Rid"
import * as QueueMod from "./Queue"
import * as SweepMod from "./Sweep"
import * as BranchMod from "./Branch"
import * as ApiNameMod from "./ApiName"
import * as RecordsMod from "./Records"

/** Types every service depends on. */
export namespace Foundations {
    /** `Foundations.Rid<S, T>` (type) and `Foundations.Rid.generateSchema / create / parse` (values). */
    export import Rid = RidMod.Rid

    /** Queue contracts: `Foundations.Queue.define({ name, job, result, options })`. */
    export import Queue = QueueMod.Queue
    /** A queue of ticks the server sweeps on: `Foundations.Sweep.define({ name, result, every })`, run by `@Sweep`. */
    export import Sweep = SweepMod.Sweep

    /** One service asking another (architecture-split.md §8): contracts, the message, its failures. */

    /** A branch name. */
    export import Branch = BranchMod.Branch

    /** `Foundations.ApiName.generateSchema(kind, label, casing, reserved)`: a kind's API name schema, branded. */
    export import ApiName = ApiNameMod.ApiName

    export const MAIN_BRANCH = BranchMod.MAIN_BRANCH

    export const uuidv7 = RidMod.uuidv7

    /** Object.keys and Object.entries keeping a record's key type. */
    export const getKeys    = RecordsMod.getKeys
    export const getEntries = RecordsMod.getEntries
}
