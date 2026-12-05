import { z } from "zod"
import { Catalog } from "../Catalog"
import { Source } from "../DataConnection/Source"
import { Dataset } from "../Dataset/Dataset"
import { Credential } from "../Keychain/Credential"

// The image Python transforms run in (images/python-transforms): Python, uv, git, and Quarry's own packages
// (quarry.transforms, quarry.data_connection). Whoever runs one puts the transforms' project in CODE, sets up its
// environment with Command.Setup, and runs it with Command.Run.
export namespace PythonTransforms {

    export const NAME = "quarry/python-transforms"

    /** Where everything goes: the job's or environ's directory. */
    export const DIRECTORY = "/work"

    /** CODE, as a path in DIRECTORY: where a job's spec writes a project's files. */
    const CODE_FOLDER = "code"

    /** The transforms' project: a checkout, or a template's rendered files. */
    export const CODE = `${DIRECTORY}/${CODE_FOLDER}`

    /** Its environment: beside the project, not in it. */
    export const VENV = `${DIRECTORY}/venv`

    /** A project's files, as a job's spec writes them into DIRECTORY: under CODE. */
    export const getCodeFiles = (files: Record<string, string>): Record<string, string> =>
        Object.fromEntries(Object.entries(files).map(([file, contents]) => [`${CODE_FOLDER}/${file}`, contents]))

    /** The image's `transform` user: the project's environment and code run as it, never as root. */
    export const USER_ID = 1001

    /** Where a transform writes its outputs' files, a folder per output parameter. */
    export const OUTPUTS = `${DIRECTORY}/out`

    /**
     * Every process's environment: `transform`'s home, uv on the cache volume (/cache), with the image's Python; git
     * never prompts.
     */
    export const ENV: Record<string, string> = {
        HOME:                   "/home/transform",
        UV_CACHE_DIR:           "/cache/uv",
        UV_PROJECT_ENVIRONMENT: VENV,
        UV_LINK_MODE:           "copy",          // the cache is another filesystem
        UV_PYTHON_DOWNLOADS:    "never",
        GIT_TERMINAL_PROMPT:    "0",
    }

    /**
     * What runs in it, each from the job's or environ's directory, as USER_ID: the pod's root keeps only SETUID and
     * SETGID, so it drops to `transform` rather than reading `transform`'s files.
     */
    export namespace Command {

        const asUser = (command: string[]): string[] =>
            ["setpriv", `--reuid=${USER_ID}`, `--regid=${USER_ID}`, "--clear-groups", ...command]

        /** The project's environment, from its lock: a venv that also sees the image's packages, then `uv sync`. */
        export const Setup: string[][] = [
            asUser(["uv", "venv", "--quiet", "--system-site-packages", VENV]),
            asUser(["uv", "--directory", CODE, "sync", "--quiet", "--frozen", "--no-dev"]),
        ]

        /**
         * One transform, from the project (where it finds its pipeline): its handoff, then the answers to its requests,
         * on stdin; its requests and events alone on stdout (fd 3, given the exec's stdout), in Stdio's envelopes:
         * Catalog.DatasetsOutput's, for its outputs. Everything else it prints goes to stderr.
         */
        export const Run: string[] = asUser([
            "sh", "-c", `cd ${CODE} && QUARRY_EVENTS_FD=3 exec ${VENV}/bin/python -m quarry.transforms.run 3>&1 1>&2`,
        ])
    }

    /**
     * What Command.Run reads first, one line on its stdin: the transform, and its inputs, outputs, credentials and
     * sources by parameter, as quarry.transforms.run turns them into the function's arguments.
     */
    export namespace Handoff {

        const Version = z.object({
            sequence: Dataset.Sequence,
            files:    z.string().array(),                           // signed read URLs
            schema:   Catalog.TabularSchema.Schema.nullable(),
        })

        export const Schema = z.object({
            jobRid:      z.string(),
            transform:   z.string(),
            inputs:      z.record(z.string(), Version.extend({
                rid:     Dataset.Rid,
                lastRun: Version.nullable(),                        // null: not asked for, or nothing read it yet
            })),
            outputs:     z.record(z.string(), z.object({
                rid:       Dataset.Rid,
                directory: z.string(),
            })),
            credentials: z.record(z.string(), Credential.Revealed),
            sources:     z.record(z.string(), z.object({
                rid:        Source.Rid,
                config:     Source.Config,
                credential: Credential.Revealed.nullable(),
            })),
        })

        /** What its owner gathers: each input's signed read URLs, each output's dataset; the rest as it goes in. */
        export const Request = Schema.omit({ inputs: true, outputs: true }).extend({
            inputs:  z.record(z.string(), z.object({
                rid:     Dataset.Rid,
                version: Catalog.SignedUrl.Read.Schema,
                lastRun: Catalog.SignedUrl.Read.Schema.nullable(),
            })),
            outputs: z.record(z.string(), Dataset.Rid),
        })
        export type  Request = z.infer<typeof Request>

        /** Each input's files as their URLs, each output a folder of its own under OUTPUTS. */
        export const create = (request: Request): Handoff => {

            const { inputs, outputs, ...rest } = request

            const handoff: Handoff = { ...rest, inputs: {}, outputs: {} }

            for (const [parameter, { rid, version, lastRun }] of Object.entries(inputs))
                handoff.inputs[parameter] = {
                    rid,
                    ...getVersion(version),
                    lastRun: lastRun ? getVersion(lastRun) : null,
                }

            for (const [parameter, rid] of Object.entries(outputs))
                handoff.outputs[parameter] = {
                    rid,
                    directory: `${OUTPUTS}/${parameter}`,
                }

            return handoff
        }

        const getVersion = ({ sequence, files, schema }: Catalog.SignedUrl.Read) => ({
            sequence,
            files: files.map(file => file.url),
            schema,
        })
    }
    export type Handoff = z.infer<typeof Handoff.Schema>

    /** Each setup step's longest: a cold `uv sync` downloads everything. */
    export const SETUP_TIMEOUT_MINUTES = 10
}
