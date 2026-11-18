// Object.keys and Object.entries with the record's own key type: a branded key, `Property.ApiName`, stays branded.
// Records built from a schema only hold keys of that type, so nothing is checked.

export function getKeys<R extends object>(record: R): (keyof R & string)[] {
    return Object.keys(record) as (keyof R & string)[]
}

export function getEntries<R extends object>(record: R): [keyof R & string, Exclude<R[keyof R], undefined>][] {
    return Object.entries(record) as [keyof R & string, Exclude<R[keyof R], undefined>][]
}
