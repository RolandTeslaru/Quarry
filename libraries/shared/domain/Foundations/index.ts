import * as RidMod   from "./Rid"
import * as UuidMod  from "./uuidv7"
import * as QueueMod from "./Queue"
import * as SweepMod from "./Sweep"
import * as BranchMod from "./Branch"
import * as ApiNameMod from "./ApiName"
import * as RecordsMod from "./Records"
import * as PaginationMod from "./Pagination"
import * as SortMod from "./Sort"

/** Types every service depends on. */
export namespace Foundations {
    /** `Foundations.Rid<S, T>` (type) and `Foundations.Rid.generateSchema / create / unpack` (values). */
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

    /** `Foundations.Pagination.Offset` for ranked results, `.Cursor` for lists that grow at the top. */
    export import Pagination = PaginationMod.Pagination

    /** `Foundations.Sort.generateSchema(["name", "updatedAt"])`: what a list can be ordered by. */
    export import Sort = SortMod.Sort

    export const MAIN_BRANCH = BranchMod.MAIN_BRANCH

    export const uuidv7 = UuidMod.uuidv7

    export const getKeys = RecordsMod.getKeys
}
