// A LIKE pattern for `text` anywhere, its own wildcards and escape character read as plain text.
export function getContainsPattern(text: string): string {
    return `%${text.replace(/[\\%_]/g, character => `\\${character}`)}%`;
}
