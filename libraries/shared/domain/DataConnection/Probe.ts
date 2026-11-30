import { z } from "zod"
import { Environ } from "../OSEnvironment/Environ"
import { Image } from "../OSEnvironment/Image"

// Asking a source's system something while a user waits: Test, Explore and Preview on its page. A probe is a function
// in its connector template's probe.py, run in the type's probe environ: one per template version, materialized the
// first time and shared by every source of the type. The source goes in revealed, on stdin; one JSON object comes back.
export namespace Probe {

    export const Name = z.enum(["test", "explore", "preview"])
    export type  Name = z.infer<typeof Name>

    // Where the template is written in the environ, and its Python environment.
    export const DIRECTORY = "/work/connector"
    export const VENV      = "/home/transform/venv"

    // What the runner prints: the probe's answer, or the message it raised.
    export const Output = z.union([
        z.object({ result: z.unknown() }),
        z.object({ error: z.object({ message: z.string() }) }),
    ])
    export type  Output = z.infer<typeof Output>

    // A template version's environ: a new version gets a new one, with its new code.
    export const getEnvironKey = (templateId: string, templateVersion: number): Environ.Stable.Key =>
        `${templateId}:${templateVersion}`

    // The template's files, its environment installed once from their lock (the uv cache shared with jobs'), then kept,
    // stopped after ten idle minutes.
    export const getEnvironSpec = (image: Image, files: Record<string, string>): Environ.Stable.Spec => ({
        image,
        compute:     { cpuCores: 0.5, memoryGb: 1 },
        idleMinutes: 10,
        user:        "transform",
        directory:   DIRECTORY,
        files,
        env:         {
            UV_CACHE_DIR:           "/cache/uv",
            UV_PROJECT_ENVIRONMENT: VENV,
            UV_LINK_MODE:           "copy",
            UV_PYTHON_DOWNLOADS:    "never",
        },
        volumes:     { "quarry-cache-code-workspace": "/cache" },
        setup:       [
            ["uv", "venv", "--quiet", "--system-site-packages", VENV],
            ["uv", "sync", "--quiet", "--frozen", "--no-dev"],
        ],
    })

    export const getCommand = (name: Name): string[] =>
        [`${VENV}/bin/python`, "-m", "quarry.data_connection.run", name]
}
