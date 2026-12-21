import { Path } from "./path"
import { Query } from "./query"
import { and, as, compare, fn, inList, isNotNull, isNull, not, or, parameter, ref } from "./expression"

export * as GQL from "./builder"

export const gql = {
    path:  () => new Path(),
    match: Query.match,
    ref,
    parameter,
    as,
    compare,
    and,
    or,
    not,
    inList,
    isNull,
    isNotNull,
    fn,
}
