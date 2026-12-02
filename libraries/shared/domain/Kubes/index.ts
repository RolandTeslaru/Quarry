import { z } from "zod"
import { Kubernetes } from "../Kubernetes"

/** Containers run on Kubernetes for other services: environs kept by key, jobs for one piece of work. */
export namespace Kubes {

    /** What a pod runs: `quarry/code-workspace-runtime:0.4.0`, a registry first if it isn't local (`ghcr.io/…`). */
    export namespace Image {

        export const Schema = z.string()
            .regex(/^[a-z0-9][a-z0-9._/:@-]*$/, "Not an image reference")
            .brand("Kubes.Image")
    }
    export type Image = z.infer<typeof Image.Schema>

    /**
     * What an environ or job is made from, asked for by its owner. It runs as the image's user, or `runAsUser`, in `directory`: the files are written there,
     * then the setup commands run there, once, in order, before its first exec.
     */
    export namespace Spec {

        /** A setup step (an environment's install) may take minutes the first time. */
        export const SETUP_TIMEOUT_SECONDS = 10 * 60

        export const Compute = z.object({
            cpuCores: z.number().positive(),
            memoryGb: z.number().positive(),
        })
        export type  Compute = z.infer<typeof Compute>

        /** What the scheduler reserves for it (requests), and the most it may use (limits). */
        export const Resources = z.object({
            requests: Compute,
            limits:   Compute,
        })
        export type  Resources = z.infer<typeof Resources>

        export namespace Base {

            export const Schema = z.object({
                image:     Image.Schema,
                resources: Resources,
                directory: z.string().startsWith("/"),
                files:     z.record(z.string(), z.string()),                                // path in the directory → its contents
                env:       z.record(z.string(), z.string()).default({}),
                volumes:   z.record(z.string(), z.string().startsWith("/")).default({}),   // a shared volume's name → its mount
                setup:     z.string().array().min(1).array().default([]),
                runAsUser: z.number().int().nonnegative().optional(),                      // a user id, as Kubernetes takes it
            })
        }
        export type Base = z.infer<typeof Base.Schema>

        /** Asked for on every `environ.ensure`: enough to make it again. Only its directory survives it sleeping. */
        export namespace Environ {

            export const Schema = Base.Schema.extend({
                idleMinutes: z.number().int().positive(),       // scaled to zero after this long without an exec
                ports:       z.number().int().min(1).max(65535).array().default([]),   // reachable from outside the cluster
                command:     z.string().array().min(1).optional(),     // its main process; kept alive for execs if none
                readinessPort: z.number().int().min(1).max(65535).optional(),       // ready once it accepts connections here
            })

            /** What it's materialized from (all but its idle minutes): another hash materializes it again. Web Crypto, so it runs anywhere. */
            export const getHash = async (spec: Environ): Promise<string> => {
                const { idleMinutes, ...materialized } = spec

                const bytes  = new TextEncoder().encode(JSON.stringify(materialized, getSortedKeys))
                const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))

                return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("")
            }
        }
        export type Environ = z.infer<typeof Environ.Schema>

        /** Its Job ends once its lifetime has passed: nothing outlives it, even if forgotten. */
        export namespace Job {

            export const Schema = Base.Schema.extend({
                lifetimeMinutes: z.number().int().positive(),
            })
        }
        export type Job = z.infer<typeof Job.Schema>

        /** Records' keys sorted, so the same spec always serializes the same. */
        const getSortedKeys = (_key: string, value: unknown): unknown =>
            value && typeof value === "object" && !Array.isArray(value)
                ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
                : value
    }

    /** The service that keeps an environ or job: the reason of its `Principal.SELF` (`data-connection`). */
    export const Owner = z.string().regex(/^[a-z][a-z0-9-]*$/, "kebab-case service")
    export type  Owner = z.infer<typeof Owner>

    /**
     * A container kept for its owner, found by key (`postgres:1`): a StatefulSet with one pod and its own volume. Scaled to
     * zero when idle and woken by its next exec; only its directory, on its volume, survives sleeping. A handle its owner
     * holds: Kubernetes is its only record.
     */
    export namespace Environ {

        /** How often idle environs are looked for, and put to sleep. */
        export const IDLE_SWEEP_INTERVAL_MS = 60_000

        /** Waiting for another request's environ to be materialized: its setup may take minutes the first time. */
        export const WAIT_POLL_MS    = 1_000
        export const WAIT_TIMEOUT_MS = 11 * 60_000

        /** What its owner finds it by, unique among its environs. */
        export const Key = z.string().min(1).max(200)
        export type  Key = z.infer<typeof Key>

        /** Where one of its ports is reached from outside the cluster: the same while it sleeps and wakes. */
        export const Address = z.object({
            host: z.string(),
            port: z.number().int(),
        })
        export type  Address = z.infer<typeof Address>

        /**
         * How far its materialization has got. `creating`: a request is writing its files and running its setup, the first
         * time or after its spec changed · `ready`: materialized, awake or asleep · `failed`: materializing failed, with why.
         */
        export const State = z.enum(["creating", "ready", "failed"])
        export type  State = z.infer<typeof State>

        /** What Kubes keeps on its StatefulSet: Kubernetes is its only record. */
        export const ANNOTATIONS = {
            key:          "kubes.quarry/key",
            specHash:     "kubes.quarry/spec-hash",
            state:        "kubes.quarry/state",
            failure:      "kubes.quarry/failure",
            idleMinutes:  "kubes.quarry/idle-minutes",
            lastActiveAt: "kubes.quarry/last-active-at",
        } as const

        export const Schema = z.object({
            name:  Kubernetes.StatefulSet.Name,      // its pod is `<name>-0`
            key:   Key,
            owner: Owner,
        })
    }
    export type Environ = z.infer<typeof Environ.Schema>

    /** A container for one piece of work: a Job and its one pod, deleted by its owner when done, or once its lifetime has passed. */
    export namespace Job {

        export const Schema = z.object({
            name:    Kubernetes.Job.Name,
            podName: Kubernetes.Pod.Name,            // what an exec runs in: Kubernetes names it
            owner:   Owner,
        })
    }
    export type Job = z.infer<typeof Job.Schema>
}
