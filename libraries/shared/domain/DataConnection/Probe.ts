import { z } from "zod"
import { Credential } from "../Keychain/Credential"
import { Kubes } from "../Kubes"
import { Source } from "./Source"

// Asking a source's system something while a user waits: Test, Explore and Preview on its page. A probe is a function
// in its connector template's probe.py, run in the type's probe environ: one per template version, materialized the
// first time and shared by every source of the type. The source goes in revealed, on stdin; one JSON object comes back.
export namespace Probe {

    export const Name = z.enum(["test", "explore", "preview", "browse"])
    export type  Name = z.infer<typeof Name>

    // Where the template is written in the environ, and its Python environment: both on the environ's volume, so they
    // survive it sleeping.
    export const DIRECTORY = "/work/connector"
    export const VENV      = `${DIRECTORY}/.venv`

    // The runtime image's `transform` user: probes run unprivileged, as transforms do.
    export const USER_ID = 1001

    // What the runner reads on stdin: the source, revealed, and the probe's arguments.
    export const Request = z.object({
        source:    z.object({
            rid:        Source.Rid,
            config:     Source.Config,
            credential: z.object({ rid: Credential.Rid, values: Credential.Values }).nullable(),
        }),
        arguments: z.record(z.string(), z.unknown()),
    })
    export type  Request = z.infer<typeof Request>

    // What the runner prints: the probe's answer, or the message it raised.
    export const Output = z.union([
        z.object({ result: z.unknown() }),
        z.object({ error: z.object({ message: z.string() }) }),
    ])
    export type  Output = z.infer<typeof Output>

    // The runner prints one JSON object. Anything else (Python failing to start) is Quarry's failure, with its stderr.
    export const parseStdout = (stdout: string, stderr: string, exitCode: number): Output => {
        try {
            return Output.parse(JSON.parse(stdout))
        }
        catch {
            throw new Error(`The probe runner exited ${exitCode}: ${stderr.trim().slice(-2000)}`)
        }
    }

    // A template version's environ: a new version gets a new one, with its new code.
    export const getEnvironKey = (templateId: string, templateVersion: number): Kubes.Environ.Key =>
        `${templateId}:${templateVersion}`

    // The template's files, its environment installed once from their lock (uv's cache shared by every probe), then
    // kept, asleep after ten idle minutes. A probe is a short burst: little reserved, two cores at most.
    export const getEnvironSpec = (image: Kubes.Image, files: Record<string, string>): Kubes.Spec.Environ => ({
        image,
        resources:   {
            requests: { cpuCores: 0.1, memoryGb: 0.25 },
            limits:   { cpuCores: 2,   memoryGb: 1 },
        },
        idleMinutes: 10,
        runAsUser:   USER_ID,
        directory:   DIRECTORY,
        files,
        env:         {
            UV_CACHE_DIR:           "/cache/uv",
            UV_PROJECT_ENVIRONMENT: VENV,
            UV_LINK_MODE:           "copy",
            UV_PYTHON_DOWNLOADS:    "never",
        },
        volumes:     { "quarry-cache-data-connection": "/cache" },
        setup:       [
            ["uv", "venv", "--quiet", "--system-site-packages", VENV],
            ["uv", "sync", "--quiet", "--frozen", "--no-dev"],
        ],
        ports:       [],
    })

    export const getCommand = (name: Name): string[] =>
        [`${VENV}/bin/python`, "-m", "quarry.data_connection.run", name]
}
