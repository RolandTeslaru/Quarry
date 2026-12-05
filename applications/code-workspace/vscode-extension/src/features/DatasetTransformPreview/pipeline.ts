import { spawn } from 'node:child_process'
import * as path from 'node:path'
import * as vscode from 'vscode'
import { CodeWorkspace } from '@quarry/shared/domain'

/** Rows sampled from each input. */
export const PREVIEW_ROWS = 1000

/** Importing the pipeline, to list its transforms. */
const LIST_TIMEOUT_MS = 60_000

/** Sampling every input, then running the transform. */
const PREVIEW_TIMEOUT_MS = 300_000

/**
 * The workspace's pipeline, as the working copy declares it: its own environment imports it. A pipeline that doesn't
 * import is an answer (`{ error }`), not a failure.
 */
export async function getTransformsFromFolder(folder: vscode.Uri): Promise<CodeWorkspace.Transform.Listing> {
    const stdout = await runPreviewModule(folder, ['--list'], {}, LIST_TIMEOUT_MS)

    return CodeWorkspace.Transform.Listing.parse(JSON.parse(stdout!))
}

/**
 * One transform on samples of its inputs, read from Quarry as the user (the session's token). Null if it was
 * cancelled: cancelling kills it.
 */
export async function runPreview(
    folder:       vscode.Uri,
    name:         CodeWorkspace.ModuleFunctionPath,
    session:      { token: string; serverUrl: string },
    cancellation: vscode.CancellationToken,
): Promise<CodeWorkspace.Preview.Result | null> {
    const args = [name, '--rows', String(PREVIEW_ROWS)]
    const env  = { QUARRY_TOKEN: session.token, QUARRY_SERVER_URL: session.serverUrl }

    const stdout = await runPreviewModule(folder, args, env, PREVIEW_TIMEOUT_MS, cancellation)

    return stdout === null ? null : CodeWorkspace.Preview.Result.parse(JSON.parse(stdout))
}

/** `src/sales_cleaning/datasets/example.py` → `sales_cleaning.datasets.example` — the prefix of its transforms' names. */
export function getModuleName(folder: vscode.Uri, file: vscode.Uri): string | null {
    const relative = path.relative(path.join(folder.fsPath, 'src'), file.fsPath)

    if (relative.startsWith('..') || !relative.endsWith('.py'))
        return null

    return relative.slice(0, -'.py'.length).split(path.sep).filter(part => part !== '__init__').join('.')
}

/**
 * `python -m quarry.transforms.preview …` from the working copy's own environment: its stdout whole, one JSON object
 * even when the transform raised (exit 1). Nothing printed is a failure, with its stderr. Null if it was cancelled.
 */
function runPreviewModule(
    folder:        vscode.Uri,
    args:          string[],
    env:           Record<string, string>,
    timeoutMs:     number,
    cancellation?: vscode.CancellationToken,
): Promise<string | null> {
    return new Promise((resolve, reject) => {
        const child = spawn(path.join(folder.fsPath, '.venv', 'bin', 'python'), ['-m', 'quarry.transforms.preview', ...args], {
            cwd:     folder.fsPath,
            env:     { ...process.env, ...env },
            timeout: timeoutMs,
            stdio:   ['ignore', 'pipe', 'pipe'],
        })

        let stdout    = ''
        let stderr    = ''
        let cancelled = false

        const listener = cancellation?.onCancellationRequested(() => {
            cancelled = true
            child.kill()
        })

        child.stdout.on('data', (chunk: Buffer) => {
            stdout += chunk
        })

        child.stderr.on('data', (chunk: Buffer) => {
            stderr += chunk
        })

        child.on('error', reject)

        child.on('close', (code) => {
            listener?.dispose()

            if (cancelled)
                return resolve(null)

            if (!stdout.trim())
                return reject(new Error(stderr.trim() || `The preview printed nothing (exit code ${code})`))

            resolve(stdout)
        })
    })
}
