// Distribute over each record so a union keeps its distinct key and value pairs.
type RecordEntry<R> = R extends object ? {
    [K in keyof R]-?: [K extends number ? `${K}` : K, Required<R>[K]]
}[keyof R & (string | number)] : never

declare global {

    interface ObjectConstructor {

        entries<R extends Record<string, unknown>>(record: R): RecordEntry<R>[]
    }
}



export function getKeys<R extends object>(record: R): (keyof R & string)[] {
    return Object.keys(record) as (keyof R & string)[]
}
