import { execFileSync } from 'node:child_process'
import { copyFileSync, lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, normalize } from 'node:path'
import { parseArgs } from 'node:util'
import { review } from './conventions.mjs'

const MAX_DIFF_BYTES = 32 * 1024 * 1024

const { values, positionals } = parseArgs({
    options: {
        base: {
            type:    'string',
            default: 'HEAD',
        },
    },
    allowPositionals: true,
})

const base  = git('rev-parse', '--verify', '--end-of-options', values.base + '^{commit}').trim()
const paths = new Set(positionals.map(path => normalize(path)))

// Git needs untracked destinations in the index to recognize moves. Keep the user's index untouched.
const directory = mkdtempSync(join(tmpdir(), 'quarry-review-'))

try {
    const index = join(directory, 'index')

    copyFileSync(git('rev-parse', '--git-path', 'index').trim(), index)
    process.env.GIT_INDEX_FILE = index

    git('add', '--intent-to-add', '--', '.')
    reviewChanges(base, paths)
}
finally {
    rmSync(directory, { recursive: true })
}



function reviewChanges(base, paths) {

    for (const [file, previous] of getChanges(base)) {
        if (paths.size && !paths.has(file))
            continue

        if (!/\.tsx?$/.test(file) || file.endsWith('.gen.ts') || !lstatSync(file).isFile())
            continue

        const lines = previous ? getChangedLines(base, previous, file) : undefined

        if (lines?.size === 0)
            continue

        review(file, readFileSync(file, 'utf8'), (line, message) => {
            if (lines && !lines.has(line))
                return false

            console.log(`${file}:${line}  ${message}`)
            return true
        })
    }
}



function git(...args) {
    return execFileSync('git', ['--literal-pathspecs', ...args], {
        encoding:  'utf8',
        maxBuffer: MAX_DIFF_BYTES,
    })
}



// Detect renames before filtering paths so moving a file doesn't flag its entire contents.
function getChanges(base) {

    const changes = new Map()
    const tracked = git('diff', '--name-status', '-z', '--find-renames', '--diff-filter=AMR', base, '--')
    const fields  = tracked.split('\0')

    let index = 0

    while (fields[index]) {
        const status = fields[index++]
        const path   = fields[index++]

        if (status.startsWith('R')) {
            const destination = fields[index++]

            changes.set(destination, path)
        }
        else {
            changes.set(path, status === 'A' ? undefined : path)
        }
    }

    return changes
}



function getChangedLines(base, previous, file) {

    const patch = git(
        'diff', '--no-ext-diff', '--no-textconv', '--no-color', '--find-renames',
        '--unified=0', '--inter-hunk-context=0', base, '--', previous, file,
    )

    const lines = new Set()

    for (const [, start, count = '1'] of patch.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
        const end = Number(start) + Number(count)

        for (let line = Number(start); line < end; line++)
            lines.add(line)
    }

    return lines
}
