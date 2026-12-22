export type Value = string | number | boolean | bigint

export const OPERATORS = Object.freeze(["=", "<>", "<", ">", "<=", ">="] as const)
export type Operator = typeof OPERATORS[number]

export const FUNCTIONS = Object.freeze([
    "COUNT", "SUM", "AVG", "MIN", "MAX", "LOWER", "UPPER", "ELEMENT_ID", "PATH_LENGTH",
] as const)

export interface Reference {
    readonly kind:      "reference"
    readonly variable:  string
    readonly property?: string
}

export interface Call {
    readonly kind:     "call"
    readonly name:     typeof FUNCTIONS[number]
    readonly argument: Term | "*"
}

export interface Parameter {
    readonly kind: "parameter"
    readonly name: string
}

export interface Literal {
    readonly kind:  "value"
    readonly value: Value
}

export type Term  = Reference | Call | Parameter | Literal
export type Input = string | Term

export interface Projection {
    readonly expression: Term
    readonly alias?:     string
}

export type Predicate =
    | {
        readonly kind:   "membership"
        readonly term:   Term
        readonly values: readonly Value[]
    }
    | {
        readonly kind:  "contains"
        readonly left:  Term
        readonly right: Term
    }
    | {
        readonly kind:     "comparison"
        readonly left:     Term
        readonly operator: Operator
        readonly right:    Value | Term
    }
    | {
        readonly kind:    "null"
        readonly term:    Term
        readonly negated: boolean
    }
    | {
        readonly kind:     "and" | "or"
        readonly operands: readonly Predicate[]
    }
    | {
        readonly kind:    "not"
        readonly operand: Predicate
    }

export type Condition = [Predicate] | [Input, Operator, Value | Term]



export function parameter(name: string): Parameter {
    return {
        kind: "parameter",
        name,
    }
}



export function value(value: Value): Literal {
    return {
        kind: "value",
        value,
    }
}



export function ref(variable: string, property?: string): Reference {
    return {
        kind: "reference",
        variable,
        property,
    }
}



export function term(input: Input): Term {
    if (typeof input !== "string")
        return input

    const dot = input.indexOf(".")

    if (dot === -1)
        return ref(input)

    return ref(input.slice(0, dot), input.slice(dot + 1))
}



export function as(input: Input, alias: string): Projection {
    return {
        expression: term(input),
        alias,
    }
}



export function compare(left: Input, operator: Operator, right: Value | Term): Predicate {
    return {
        kind: "comparison",
        left: term(left),
        operator,
        right,
    }
}



export function condition(args: Condition): Predicate {
    if (args.length === 1)
        return args[0]

    return compare(...args)
}



export function and(...operands: Predicate[]): Predicate {
    return {
        kind: "and",
        operands,
    }
}



export function or(...operands: Predicate[]): Predicate {
    return {
        kind: "or",
        operands,
    }
}



export function not(operand: Predicate): Predicate {
    return {
        kind: "not",
        operand,
    }
}



export function inList(input: Input, values: readonly Value[]): Predicate {
    return {
        kind:   "membership",
        term:   term(input),
        values,
    }
}



export function contains(left: Input, right: Term): Predicate {
    return {
        kind: "contains",
        left: term(left),
        right,
    }
}



export function isNull(input: Input): Predicate {
    return {
        kind:    "null",
        term:    term(input),
        negated: false,
    }
}



export function isNotNull(input: Input): Predicate {
    return {
        kind:    "null",
        term:    term(input),
        negated: true,
    }
}



function call(name: Call["name"], input: Input): Call {
    return {
        kind:     "call",
        name,
        argument: term(input),
    }
}



export const fn = {
    count(input?: Input): Call {
        if (input !== undefined)
            return call("COUNT", input)

        return {
            kind:     "call",
            name:     "COUNT",
            argument: "*",
        }
    },
    sum:        (input: Input) => call("SUM", input),
    avg:        (input: Input) => call("AVG", input),
    min:        (input: Input) => call("MIN", input),
    max:        (input: Input) => call("MAX", input),
    lower:      (input: Input) => call("LOWER", input),
    upper:      (input: Input) => call("UPPER", input),
    elementId:  (name: string) => call("ELEMENT_ID", ref(name)),
    pathLength: (name: string) => call("PATH_LENGTH", ref(name)),
}
