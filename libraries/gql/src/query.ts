import { compile, type CompiledQuery, type Parameter } from "./compiler"
import { condition, term, type Condition, type Input, type Predicate, type Projection, type Term } from "./expression"
import { Path } from "./path"
import { PostgresCompiler, type Schema } from "./postgres"

type ReturnItem = Input | Projection



export class Query {

    private constructor(public readonly statement: Query.Statement) {}



    public static match(...paths: Path.Input[]): Query {
        return new Query({
            matches: [matchClause(paths, false)],
            order:   [],
            groups:  [],
        })
    }



    public match(...paths: Path.Input[]): Query {
        return this.with({
            matches: [...this.statement.matches, matchClause(paths, false)],
        })
    }



    public optionalMatch(...paths: Path.Input[]): Query {
        return this.with({
            matches: [...this.statement.matches, matchClause(paths, true)],
        })
    }



    public where(...args: Condition): Query {
        const matches = this.statement.matches.map((match, index) => {
            if (index < this.statement.matches.length - 1)
                return match

            return {
                ...match,
                predicates: [...match.predicates, condition(args)],
            }
        })

        return this.with({ matches })
    }



    public return(items: ReturnItem | readonly ReturnItem[]): Query {
        const fields: readonly ReturnItem[] = Array.isArray(items) ? items : [items]

        return this.with({ projections: fields.map(projection) })
    }



    public returnAll(): Query {
        return this.with({ projections: "*" })
    }



    public distinct(): Query {
        return this.with({ distinct: true })
    }



    public groupBy(...variables: string[]): Query {
        return this.with({ groups: [...this.statement.groups, ...variables] })
    }



    public orderBy(input: Input, direction: Query.Direction = "asc"): Query {
        const sort = {
            expression: term(input),
            direction,
        }

        return this.with({ order: [...this.statement.order, sort] })
    }



    public offset(offset: number): Query {
        return this.with({ offset })
    }



    public limit(limit: number): Query {
        return this.with({ limit })
    }



    public compile(): CompiledQuery
    public compile(dialect: "postgres", schema: Schema, parameters?: Parameter[]): CompiledQuery
    public compile(dialect?: "postgres", schema?: Schema, parameters?: Parameter[]): CompiledQuery {
        if (!schema)
            return compile(this.statement)

        const compiler = new PostgresCompiler(schema, parameters)

        return compiler.compile(this.statement)
    }



    private with(changes: Partial<Query.Statement>): Query {
        return new Query({
            ...this.statement,
            ...changes,
        })
    }
}



export namespace Query {

    export type Direction = "asc" | "desc"

    export interface Match {
        readonly optional:   boolean
        readonly paths:      readonly Path.Pattern[]
        readonly predicates: readonly Predicate[]
    }

    export interface Sort {
        readonly expression: Term
        readonly direction:  Direction
    }

    export interface Statement {
        readonly matches:      readonly Match[]
        readonly projections?: readonly Projection[] | "*"
        readonly distinct?:    boolean
        readonly groups:       readonly string[]
        readonly order:        readonly Sort[]
        readonly offset?:      number
        readonly limit?:       number
    }
}



function matchClause(paths: Path.Input[], optional: boolean): Query.Match {
    if (!paths.length)
        throw new Error("MATCH requires a path")

    return {
        optional,
        paths:      paths.map(Path.resolve),
        predicates: [],
    }
}



function projection(item: ReturnItem): Projection {
    if (typeof item !== "string" && "expression" in item)
        return item

    return { expression: term(item) }
}
