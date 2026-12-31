export {}

// Object enumeration skips symbols and exposes numeric keys as strings.
type StringKey<K> = (K & string) | `${K & number}`

// Distribute over each record so a union keeps its distinct key and value pairs.
type RecordEntry<R> = R extends object ? {
    [K in keyof R]-?: [StringKey<K>, Required<R>[K]]
}[keyof R & (string | number)] : never

type ObjectEntry<R> =
    R extends readonly (infer V)[] ? [`${number}`, V] :
    keyof R extends never ? [string, unknown] :
    RecordEntry<R>

type EntryValue<Entry, Key> = Entry extends readonly [infer K, infer V]
    ? Key extends K ? V : never
    : never

declare global {

    interface ObjectConstructor {

        keys<R extends Record<string, unknown>>(record: R): RecordEntry<R>[0][]
        keys<R extends object>(record: R): ObjectEntry<R>[0][]

        values<R extends Record<string, unknown>>(record: R): RecordEntry<R>[1][]
        values<R extends object>(record: R): ObjectEntry<R>[1][]

        entries<R extends Record<string, unknown>>(record: R): RecordEntry<R>[]
        entries<R extends object>(record: R): ObjectEntry<R>[]

        fromEntries<const Entry extends readonly [PropertyKey, unknown]>(entries: Iterable<Entry>): {
            [Key in Entry[0]]: EntryValue<Entry, Key>
        }

        hasOwn<R extends object>(record: R, key: PropertyKey): key is keyof R

        getOwnPropertyNames<R extends Record<string, unknown>>(record: R): StringKey<keyof R>[]
        getOwnPropertySymbols<R extends object>(record: R): (keyof R & symbol)[]
        getOwnPropertyDescriptor<R extends object, K extends keyof R>(
            record: R,
            key:    K,
        ): TypedPropertyDescriptor<R[K]> | undefined
    }
}
