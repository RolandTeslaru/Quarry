import { condition, type Condition, type Predicate } from "./expression"

type Labels = string | readonly string[]

export class Path {

    public constructor(public readonly pattern: Path.Pattern = { parts: [] }) {}



    public as(alias: string): Path {
        return this.with({ alias })
    }



    public mode(mode: Path.Mode): Path {
        return this.with({ mode })
    }



    public anyPath(): Path {
        return this.with({ search: "any" })
    }



    public allPaths(): Path {
        return this.with({ search: "all" })
    }



    public anyShortest(): Path {
        return this.with({ search: "any shortest" })
    }



    public allShortest(): Path {
        return this.with({ search: "all shortest" })
    }



    public shortest(count: number): Path {
        return this.with({ search: count })
    }



    public node(variable?: string, labels?: Labels): Path {
        return this.append({
            kind:       "node",
            labels:     getLabels(labels),
            predicates: [],
            variable,
        })
    }



    public out(variable?: string, labels?: Labels): Path {
        return this.edge("out", variable, labels)
    }



    public in(variable?: string, labels?: Labels): Path {
        return this.edge("in", variable, labels)
    }



    public undirected(variable?: string, labels?: Labels): Path {
        return this.edge("undirected", variable, labels)
    }



    public anyDirection(variable?: string, labels?: Labels): Path {
        return this.edge("any", variable, labels)
    }



    public group(...alternatives: Path.Input[]): Path {
        return this.append({
            kind:         "group",
            alternatives: alternatives.map(Path.resolve),
            predicates:   [],
        })
    }



    public where(...args: Condition): Path {
        const last = this.pattern.parts.at(-1)

        if (!last)
            throw new Error("A path predicate needs a node, edge or group")

        return this.replaceLast({
            ...last,
            predicates: [...last.predicates, condition(args)],
        })
    }



    public quantify(min: number, max?: number): Path {
        const last = this.pattern.parts.at(-1)

        if (!last || last.kind === "node")
            throw new Error("Quantify an edge or a path group")

        if (last.quantifier)
            throw new Error("The pattern already has a quantifier")

        return this.replaceLast({
            ...last,
            quantifier: {
                min,
                max,
            },
        })
    }



    private with(changes: Partial<Path.Pattern>): Path {
        return new Path({
            ...this.pattern,
            ...changes,
        })
    }



    private edge(direction: Path.Direction, variable?: string, labels?: Labels): Path {
        return this.append({
            kind:       "edge",
            labels:     getLabels(labels),
            predicates: [],
            direction,
            variable,
        })
    }



    private append(part: Path.Part): Path {
        return this.with({ parts: [...this.pattern.parts, part] })
    }



    private replaceLast(part: Path.Part): Path {
        return this.with({ parts: [...this.pattern.parts.slice(0, -1), part] })
    }
}



export namespace Path {

    export type Input     = Path | ((path: Path) => Path)
    export type Mode      = "walk" | "trail" | "simple" | "acyclic"
    export type Direction = "out" | "in" | "undirected" | "any"
    export type Search    = "any" | "all" | "any shortest" | "all shortest" | number

    export interface Quantifier {
        readonly min:  number
        readonly max?: number
    }

    interface Element {
        readonly variable?: string
        readonly labels:    readonly string[]
    }

    export type Part = (
        | Element & { readonly kind: "node" }
        | Element & {
            readonly kind:        "edge"
            readonly direction:   Direction
            readonly quantifier?: Quantifier
        }
        | {
            readonly kind:         "group"
            readonly alternatives: readonly Pattern[]
            readonly quantifier?:  Quantifier
        }
    ) & { readonly predicates: readonly Predicate[] }

    export interface Pattern {
        readonly alias?:  string
        readonly search?: Search
        readonly mode?:   Mode
        readonly parts:   readonly Part[]
    }

    export function resolve(input: Input): Pattern {
        const path = typeof input === "function" ? input(new Path()) : input

        return path.pattern
    }
}



function getLabels(labels?: Labels): readonly string[] {
    if (labels === undefined)
        return []

    if (typeof labels === "string")
        return [labels]

    if (!labels.length)
        throw new Error("A label alternative requires at least one label")

    return [...labels]
}
