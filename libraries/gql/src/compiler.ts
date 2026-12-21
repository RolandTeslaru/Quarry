import { FUNCTIONS, OPERATORS, type Predicate, type Term, type Value } from "./expression"
import { identifier, variable } from "./identifiers"
import type { Path } from "./path"
import type { Query } from "./query"

export type Dialect = "gql" | "pggraph"
export type Parameter = Value | readonly Value[]

export interface CompiledQuery {
    text:       string
    parameters: Parameter[]
}



export function compile(statement: Query.Statement, dialect: Dialect = "gql"): CompiledQuery {
    const compiler = new Compiler(dialect)

    return compiler.compile(statement)
}



class Compiler {

    private readonly parameters: Parameter[] = []



    private readonly bindings = new Set<string>()



    public constructor(private readonly dialect: Dialect) {}



    public compile(statement: Query.Statement): CompiledQuery {

        const { matches, projections, distinct, groups, order, offset, limit } = statement

        if (!projections?.length)
            throw new Error("A query requires a nonempty RETURN")

        const clauses: string[] = []

        for (const match of matches) {
            for (const pattern of match.paths)
                this.declare(pattern)

            const clause = match.optional ? "OPTIONAL MATCH" : "MATCH"
            const paths  = match.paths.map(path => this.path(path))

            clauses.push(`${clause} ${paths.join(", ")}`)

            if (match.predicates.length)
                clauses.push(this.where(match.predicates))
        }

        let fields = "*"

        if (projections !== "*") {
            const items = projections.map(({ expression, alias }) => {
                const field = this.term(expression)

                if (alias === undefined)
                    return field

                return `${field} AS ${identifier(alias)}`
            })

            fields = items.join(", ")

            for (const { alias } of projections)
                if (alias !== undefined)
                    this.bindings.add(alias)
        }

        clauses.push(distinct ? `RETURN DISTINCT ${fields}` : `RETURN ${fields}`)

        if (groups.length) {
            const keys = groups.map(name => this.reference(name))

            clauses.push("GROUP BY " + keys.join(", "))
        }

        if (order.length) {
            const keys = order.map(({ expression, direction }) => {
                const sort = keyword(direction, ["asc", "desc"])

                return `${this.term(expression)} ${sort}`
            })

            clauses.push("ORDER BY " + keys.join(", "))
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



    private declare(pattern: Path.Pattern): void {
        if (pattern.alias !== undefined)
            this.bindings.add(pattern.alias)

        for (const part of pattern.parts) {
            if (part.kind === "group") {
                for (const alternative of part.alternatives)
                    this.declare(alternative)
            } else if (part.variable !== undefined) {
                this.bindings.add(part.variable)
            }
        }
    }



    private path(pattern: Path.Pattern): string {

        const { alias, search, mode, parts } = pattern

        if (!parts.length || parts[0]?.kind === "edge" || parts.at(-1)?.kind === "edge")
            throw new Error("A path must start and end with a node or group")

        const prefix: string[] = []

        if (alias !== undefined)
            prefix.push(`${variable(alias)} =`)

        if (typeof search === "number")
            prefix.push(`SHORTEST ${integer(search, 1)}`)
        else if (search !== undefined)
            prefix.push(keyword(search, ["any", "all", "any shortest", "all shortest"]))

        if (mode !== undefined)
            prefix.push(keyword(mode, ["walk", "trail", "simple", "acyclic"]))

        const body = parts.map((part, index) => {
            if (part.kind !== "group" && part.kind === parts[index - 1]?.kind)
                throw new Error("Alternate nodes and edges within a path")

            return this.part(part)
        })

        return [...prefix, body.join("")].join(" ")
    }



    private part(part: Path.Part): string {

        if (part.kind === "group") {
            if (!part.alternatives.length)
                throw new Error("A path group requires at least one path")

            const alternatives = part.alternatives.map(pattern => {
                if (pattern.search !== undefined)
                    throw new Error("A path search selector belongs on the outer path")

                return this.path(pattern)
            })

            const group = alternatives.join(" | ") + this.where(part.predicates, " ")

            return `(${group})` + quantifier(part.quantifier)
        }

        let body = part.variable === undefined ? "" : variable(part.variable)

        if (part.labels.length)
            body += ":" + part.labels.map(identifier).join("|")

        body += this.where(part.predicates, body ? " " : "")

        if (part.kind === "node")
            return `(${body})`

        return edge(part.direction, body) + quantifier(part.quantifier)
    }



    private where(predicates: readonly Predicate[], separator = ""): string {
        if (!predicates.length)
            return ""

        return separator + "WHERE " + predicates.map(predicate => this.predicate(predicate)).join(" AND ")
    }



    private predicate(predicate: Predicate): string {
        switch (predicate.kind) {
            case "and":
            case "or": {
                if (!predicate.operands.length)
                    throw new Error("A logical expression requires at least one predicate")

                const separator = predicate.kind === "and" ? " AND " : " OR "
                const operands  = predicate.operands.map(operand => this.predicate(operand))

                return "(" + operands.join(separator) + ")"
            }
            case "not":
                return `NOT (${this.predicate(predicate.operand)})`
            case "null": {
                const test = predicate.negated ? "IS NOT NULL" : "IS NULL"

                return `${this.term(predicate.term)} ${test}`
            }
            case "membership":
                return `${this.term(predicate.term)} IN ${this.bind(predicate.values)}`
            case "comparison": {
                const { left, operator, right } = predicate
                const value = typeof right === "object" ? this.term(right) : this.bind(right)

                return `${this.term(left)} ${keyword(operator, OPERATORS)} ${value}`
            }
        }
    }



    private reference(name: string): string {
        const binding = variable(name)

        if (!this.bindings.has(binding))
            throw new Error(`Unbound GQL variable: ${binding}`)

        return binding
    }



    private term(expression: Term): string {
        if (expression.kind === "parameter") {
            if (this.dialect === "pggraph" && /^p[0-9]+$/.test(expression.name))
                throw new Error("pgGraph reserves p<number> for bound values")

            return `$${variable(expression.name)}`
        }

        if (expression.kind === "call") {
            const name = keyword(expression.name, FUNCTIONS)
            const arg  = expression.argument === "*" ? "*" : this.term(expression.argument)

            if (this.dialect === "pggraph" && name === "ELEMENT_ID")
                return `id(${arg})`

            return `${name}(${arg})`
        }

        const name = this.reference(expression.variable)

        if (expression.property === undefined)
            return name

        if (this.dialect === "pggraph" && /^[a-zA-Z_][a-zA-Z_0-9]*$/.test(expression.property))
            return `${name}.${expression.property}`

        return `${name}.${identifier(expression.property)}`
    }



    private bind(value: Parameter): string {
        this.parameters.push(value)

        if (this.dialect === "pggraph")
            return `$p${this.parameters.length}`

        return `$${this.parameters.length}`
    }
}



function edge(direction: Path.Direction, body: string): string {
    switch (direction) {
        case "out":        return `-[${body}]->`
        case "in":         return `<-[${body}]-`
        case "undirected": return `~[${body}]~`
        case "any":        return `-[${body}]-`
    }
}



function quantifier(bounds?: Path.Quantifier): string {
    if (!bounds)
        return ""

    const min = integer(bounds.min)

    if (bounds.max === undefined) {
        if (min === 0)
            return "*"

        if (min === 1)
            return "+"

        return `{${min},}`
    }

    const max = integer(bounds.max, Math.max(min, 1))

    return min === max ? `{${min}}` : `{${min},${max}}`
}



function integer(value: number, min = 0): number {
    if (!Number.isSafeInteger(value) || value < min)
        throw new RangeError(`Expected an integer of at least ${min}`)

    return value
}



function keyword(value: string, allowed: readonly string[]): string {
    if (!allowed.includes(value))
        throw new Error(`Invalid GQL keyword or operator: ${value}`)

    return value.toUpperCase()
}
