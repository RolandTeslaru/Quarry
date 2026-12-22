import { Path } from "./path"
import { Query } from "./query"
import { and, as, compare, contains, fn, inList, isNotNull, isNull, not, or, parameter, ref, value } from "./expression"

export * as GQL from "./builder"

export const gql = {
    path:  () => new Path(),
    match: Query.match,
    ref,
    parameter,
    value,
    as,
    compare,
    contains,
    and,
    or,
    not,
    inList,
    isNull,
    isNotNull,
    fn,
}
