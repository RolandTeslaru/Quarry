// The keys and patterns of a source holding files (S3), as its connector reads them: a sync's pattern is a glob over a
// file's path under the sync's folder, `*` crossing folders (Python's fnmatch).

/** "exports/orders/orders-2026-10.csv" → "orders-2026-10.csv" */
export function getFileName(key: string): string {
    return key.slice(key.lastIndexOf('/') + 1)
}

/** "exports/orders/" → "orders"; the root ("") → "/" */
export function getFolderName(prefix: string): string {
    if (prefix === '')
        return '/'

    return getFileName(prefix.slice(0, -1))
}

/** A pattern matching exactly this name: `*`, `?` and `[` taken literally, as fnmatch reads `[*]`. */
export function escapeGlob(name: string): string {
    return name.replace(/[*?[]/g, character => `[${character}]`)
}

/** Whether a name matches a pattern, as the connector's fnmatch decides; an empty pattern matches everything. */
export function matchesGlob(name: string, pattern: string): boolean {
    if (pattern === '')
        return true

    // * and ? become their regex; a [...] class stays one ([!...] negated); every other character is literal.
    const source = pattern.replace(/\[!?[^\]]*\]|[*?]|[\\^$.|+(){}]/g, token => {
        if (token === '*')
            return '.*'

        if (token === '?')
            return '.'

        if (token.startsWith('[!'))
            return `[^${token.slice(2)}`

        if (token.startsWith('['))
            return token

        return `\\${token}`
    })

    return new RegExp(`^${source}$`).test(name)
}
