import { Compiler, integer, keyword, type CompiledQuery, type Parameter } from "./compiler"
import { FUNCTIONS, type Projection, type Term, type Value } from "./expression"
import type { Path } from "./path"
import type { Query } from "./query"

type Edge = Extract<Path.Part, { kind: "edge" }>

export interface Schema {
    readonly nodes: Record<string, Schema.Node>
    readonly links: Record<string, Schema.Link>
}

export namespace Schema {

    export interface Node {
        readonly table: string // quoted SQL name
        readonly key:   string
    }

    export interface Link {
        readonly column: string // the source's foreign key to the target
    }
}



// Nodes are tables and links are foreign keys: a MATCH becomes joins.
export class PostgresCompiler extends Compiler {

    private readonly nodes = new Map<string, Schema.Node>()



    private readonly tables: string[] = []



    private readonly conditions: string[] = []



    public constructor(private readonly schema: Schema, parameters?: Parameter[]) {
        super(parameters)
    }



    public override compile(statement: Query.Statement): CompiledQuery {

        const { matches, projections, distinct, groups, order, offset, limit } = statement

        if (!projections?.length)
            throw new Error("A query requires a nonempty RETURN")

        if (groups.length)
            throw unsupported("GROUP BY")

        for (const { optional, paths, predicates } of matches) {
            if (optional)
                throw unsupported("OPTIONAL MATCH")

            for (const pattern of paths)
                this.join(pattern)

            for (const predicate of predicates)
                this.conditions.push(this.predicate(predicate))
        }

        const fields  = this.fields(projections)
        const clauses = [
            distinct ? `SELECT DISTINCT ${fields}` : `SELECT ${fields}`,
            `FROM ${this.tables.join("\n")}`,
        ]

        if (this.conditions.length)
            clauses.push(`WHERE ${this.conditions.join(" AND ")}`)

        if (order.length) {
            const keys = order.map(({ expression, direction }) => {
                const sort = keyword(direction, ["asc", "desc"])

                return `${this.term(expression)} ${sort}`
            })

            clauses.push(`ORDER BY ${keys.join(", ")}`)
        }

        if (offset !== undefined)
            clauses.push(`OFFSET ${integer(offset)}`)

        if (limit !== undefined)
            clauses.push(`LIMIT ${integer(limit)}`)

        return {
            text:       clauses.join("\n"),
            parameters: this.parameters,
        }
    }



    private join({ alias, search, mode, parts }: Path.Pattern): void {

        if (alias !== undefined || search !== undefined || mode !== undefined)
            throw unsupported("named paths, path searches and path modes")

        let previous: string | undefined
        let edge:     Edge | undefined

        for (const part of parts) {
            if (part.kind === "group")
                throw unsupported("path groups")

            if (part.kind === "edge") {
                if (part.quantifier)
                    throw unsupported("quantified links")

                if (part.predicates.length)
                    throw unsupported("link predicates")

                edge = part
                continue
            }

            const name  = part.variable ?? `node ${this.nodes.size}`
            const bound = this.nodes.has(name)
            const node  = this.nodes.get(name) ?? this.getNode(part.labels)

            this.nodes.set(name, node)
            this.bindings.add(name)

            let condition = "true"

            if (edge && previous !== undefined)
                condition = this.getJoin(previous, edge, name)

            if (bound)
                this.conditions.push(condition)
            else if (this.tables.length)
                this.tables.push(`JOIN ${node.table} ${quote(name)} ON ${condition}`)
            else
                this.tables.push(`${node.table} ${quote(name)}`)

            for (const predicate of part.predicates)
                this.conditions.push(this.predicate(predicate))

            previous = name
        }
    }



    private getNode(labels: readonly string[]): Schema.Node {

        const [label] = labels

        if (label === undefined || labels.length > 1)
            throw unsupported("nodes without exactly one label")

        const node = this.schema.nodes[label]

        if (!node)
            throw new Error(`Unknown label: ${label}`)

        return node
    }



    private getJoin(source: string, edge: Edge, target: string): string {

        const { labels, direction } = edge
        const [label] = labels

        if (label === undefined || labels.length > 1)
            throw unsupported("links without exactly one label")

        if (direction !== "out" && direction !== "in")
            throw unsupported("links without a direction")

        const link = this.schema.links[label]

        if (!link)
            throw new Error(`Unknown link: ${label}`)

        const holder = direction === "out" ? source : target
        const held   = direction === "out" ? target : source

        return `${quote(holder)}.${quote(link.column)} = ${this.getKey(held)}`
    }



    private getKey(name: string): string {

        const node = this.nodes.get(name)

        if (!node)
            throw new Error(`Not a node: ${name}`)

        return `${quote(name)}.${quote(node.key)}`
    }



    private fields(projections: readonly Projection[] | "*"): string {

        if (projections === "*") {
            const names = [...this.nodes.keys()].filter(name => !name.includes(" "))

            return names.map(name => `to_jsonb(${quote(name)}.*) AS ${quote(name)}`).join(", ")
        }

        const items = projections.map(({ expression, alias }) => {
            let field = this.term(expression)

            // An element ID is text whatever the key's type.
            if (expression.kind === "call" && expression.name === "ELEMENT_ID")
                field += "::text"

            const name = alias ?? getName(expression)

            return name === undefined ? field : `${field} AS ${quote(name)}`
        })

        for (const { alias } of projections)
            if (alias !== undefined)
                this.bindings.add(alias)

        return items.join(", ")
    }



    protected override membership(term: Term, values: readonly Value[]): string {
        return `${this.term(term)} = ANY(${this.bind(values)})`
    }



    protected override contains(left: Term, right: Term): string {
        return `strpos(${this.term(left)}, ${this.term(right)}) > 0`
    }



    protected override term(expression: Term): string {
        switch (expression.kind) {
            case "value":
                return this.bind(expression.value)
            case "parameter":
                throw unsupported("named parameters")
            case "call": {
                const { argument } = expression
                const name = keyword(expression.name, FUNCTIONS)

                if (argument === "*")
                    return `${name}(*)`

                switch (name) {
                    case "ELEMENT_ID":
                        if (argument.kind !== "reference")
                            throw new Error("An element ID needs a node")

                        return this.getKey(this.reference(argument.variable))
                    case "LOWER":
                    case "UPPER":
                        return `${name}(${this.term(argument)}::text)`
                    case "PATH_LENGTH":
                        throw unsupported("path lengths")
                }

                return `${name}(${this.term(argument)})`
            }
            case "reference": {
                const { property } = expression
                const name = this.reference(expression.variable)

                if (property !== undefined) {
                    if (!this.nodes.has(name))
                        throw new Error(`Not a node: ${name}`)

                    return `${quote(name)}.${quote(property)}`
                }

                return this.nodes.has(name) ? `to_jsonb(${quote(name)}.*)` : quote(name)
            }
        }
    }
}



function getName(expression: Term): string | undefined {
    if (expression.kind !== "reference")
        return undefined

    return expression.property ?? expression.variable
}



function quote(name: string): string {
    return `"${name.replaceAll('"', '""')}"`
}



function unsupported(feature: string): Error {
    return new Error(`The Postgres compiler doesn't support ${feature}`)
}
