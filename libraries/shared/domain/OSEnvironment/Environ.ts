import { z } from "zod"
import { Foundations } from "../Foundations"
import { Node } from "./Node"
import { Image } from "./Image"

/**
 * One container run for a service, of one of two kinds. Stable: created once on a node, stopped when idle and started
 * again without being rebuilt, its filesystem kept there; its owner finds it by key (`postgres:1`, a connector type and
 * its template's version). Ephemeral: created on a Ready node for one piece of work (a check run), removed by its owner
 * when done, or by Docker when its lifetime runs out. Only stable environs are stored: an ephemeral one is a handle its
 * owner holds.
 */
export namespace Environ {

    /** A RID, but not a library resource. */
    export type  Rid = Foundations.Rid<"os-environment", "environ">
    export const Rid = Foundations.Rid.generateSchema("os-environment", "environ")
    export const createRid = () => Foundations.Rid.create("os-environment", "environ")

    /** The service that keeps it: the reason of its `Principal.SELF` (`data-connection`). */
    export const Owner = z.string().regex(/^[a-z][a-z0-9-]*$/, "kebab-case service")
    export type  Owner = z.infer<typeof Owner>

    export const Compute = z.object({
        cpuCores: z.number().positive(),
        memoryGb: z.number().positive(),
    })
    export type Compute = z.infer<typeof Compute>

    /** Its container's name on its node: `quarry-environ-<the RID's UUID>`. */
    export const getContainerName = (rid: Rid): string => `quarry-environ-${Foundations.Rid.parse(rid).locator}`

    /** Its memory in whole megabytes, as drivers take it: 0.5 GB → 512. */
    export const getMemoryMb = (compute: Compute): number => Math.round(compute.memoryGb * 1024)

    const Base = z.object({
        rid:       Rid,
        owner:     Owner,
        image:     Image.Schema,
        compute:   Compute,
        createdAt: z.coerce.date(),
    })

    // What either kind is made from, the kinds adding how long it lives. The container runs as `user` in `directory`;
    // the files are written there, then the setup commands run there, once, in order, before its first exec.
    const SpecBase = z.object({
        image:     Image.Schema,
        compute:   Compute,
        user:      z.string().min(1),
        directory: z.string().startsWith("/"),
        files:     z.record(z.string(), z.string()),                                    // path in the directory → its contents
        env:       z.record(z.string(), z.string()).default({}),
        volumes:   z.record(z.string(), z.string().startsWith("/")).default({}),       // a named volume → where it's mounted
        setup:     z.string().array().min(1).array().default([]),
    })

    export namespace Stable {

        /** What the owner finds it by, unique among its environs. */
        export const Key = z.string().min(1).max(200)
        export type  Key = z.infer<typeof Key>

        /**
         * `creating`: its node is pulling the image, starting it and running its setup · `running` · `stopped` (idle):
         * its filesystem kept, starting it again rebuilds nothing · `failed`: creating it failed, with the reason.
         */
        export const State = z.enum(["creating", "running", "stopped", "failed"])
        export type  State = z.infer<typeof State>

        /** What its owner asks for, on every `ensureStable`: enough to create it again if it was never made, or failed. */
        export namespace Spec {

            export const Schema = SpecBase.extend({
                idleMinutes: z.number().int().positive(),
            })

            // What it's materialized from (image, files, env, volumes, setup), hashed: another hash means it has to be
            // materialized again. Records' keys are sorted, so the same spec always hashes the same. Web Crypto, so it
            // runs on the server and in the browser alike.
            export const getHash = async (spec: Spec): Promise<string> => {

                const { image, files, env, volumes, setup } = spec

                const materialized = {
                    image,
                    files:   getSorted(files),
                    env:     getSorted(env),
                    volumes: getSorted(volumes),
                    setup,
                }

                const bytes  = new TextEncoder().encode(JSON.stringify(materialized))
                const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))

                return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("")
            }

            const getSorted = (record: Record<string, string>): Record<string, string> =>
                Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)))
        }
        export type Spec = z.infer<typeof Spec.Schema>

        export const Schema = Base.extend({
            kind:         z.literal("stable"),
            key:          Key,
            specHash:     z.string(),                    // what it was materialized from: another spec's rematerializes it
            idleMinutes:  z.number().int().positive(),   // stopped after this long without an exec
            nodeRid:      Node.Rid,                      // placed once, at creation: its filesystem lives there
            state:        State,
            failure:      z.object({ message: z.string() }).nullable(),
            lastActiveAt: z.coerce.date(),
        })
    }
    export type Stable = z.infer<typeof Stable.Schema>

    export namespace Ephemeral {

        /** Its container runs `sleep` for its lifetime, then exits and is removed: nothing outlives it, even if forgotten. */
        export namespace Spec {

            export const Schema = SpecBase.extend({
                lifetimeMinutes: z.number().int().positive(),
            })
        }
        export type Spec = z.infer<typeof Spec.Schema>

        export const Schema = Base.extend({
            kind:            z.literal("ephemeral"),
            nodeRid:         Node.Rid,
            lifetimeMinutes: z.number().int().positive(),
        })
    }
    export type Ephemeral = z.infer<typeof Ephemeral.Schema>

    export const Schema = z.discriminatedUnion("kind", [Stable.Schema, Ephemeral.Schema])

    /** One process run in it, as its user, in its directory: stdin in, its exit and output back. A non-zero exit is an answer. */
    export namespace Exec {

        /** A probe answers while a user waits. */
        export const DEFAULT_TIMEOUT_SECONDS = 120

        export const Request = z.object({
            command:        z.string().array().min(1),
            stdin:          z.string().nullable().default(null),
            env:            z.record(z.string(), z.string()).default({}),
            timeoutSeconds: z.number().int().positive().default(DEFAULT_TIMEOUT_SECONDS),
        })
        export type  Request = z.input<typeof Request>

        export const Result = z.object({
            exitCode: z.number().int(),
            stdout:   z.string(),
            stderr:   z.string(),
        })
        export type  Result = z.infer<typeof Result>
    }
}
export type Environ = z.infer<typeof Environ.Schema>
