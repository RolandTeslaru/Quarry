import * as SortMod        from "./Sort"
import * as ScopeMod       from "./Scope"
import * as QuicksearchMod from "./Quicksearch"
import * as SQLMod         from "./SQL"

export namespace Query {

    export import Filter      = ScopeMod.Filter
    export import Sort        = SortMod.Sort
    export import Scope       = ScopeMod.Scope
    export import Quicksearch = QuicksearchMod.Quicksearch
    export import SQL         = SQLMod.SQL
}
