import { z } from "zod"

/** Kubernetes' own objects, as Kubes names them: their names, branded per kind, and how it waits and execs. See docs/research/kubernetes.md. */
export namespace Kubernetes {

    /** Where Quarry's objects live, unless the server is told otherwise (`KUBES_NAMESPACE`). */
    export const DEFAULT_NAMESPACE = "quarry"

    /** Where a node's ports are reached from, unless the server is told otherwise (`KUBES_NODE_HOST`): Docker Desktop's are on this machine. */
    export const DEFAULT_NODE_HOST = "127.0.0.1"

    /** How often a wait asks Kubernetes again. */
    export const POLL_MS = 250

    /** How Kubernetes names its objects: each kind generates its own branded schema, with the rule its API enforces. */
    export namespace Name {

        /** A DNS label: lowercase letters, digits and `-`, starting and ending with a letter or digit. */
        const LABEL = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/

        /** A DNS subdomain: labels joined by dots. */
        const SUBDOMAIN = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/

        export type Form = "label" | "subdomain"

        /** A kind's name schema, branded `Kubernetes.<kind>.Name` so one kind's can't stand in for another's. */
        export function generateSchema<K extends string>(kind: K, form: Form, maxLength: number) {
            return z.string()
                .max(maxLength)
                .regex(form === "label" ? LABEL : SUBDOMAIN, `Not a Kubernetes ${kind} name`)
                .brand<`Kubernetes.${K}.Name`>()
        }
    }

    /** The smallest thing Kubernetes runs: one or more containers sharing a network address and volumes, on one node. */
    export namespace Pod {

        export const Name = Kubernetes.Name.generateSchema("Pod", "subdomain", 253)
        export type  Name = z.infer<typeof Name>

        /** Waiting to be ready: pulling its image, or for room on a node (Pending). */
        export const READY_TIMEOUT_MS = 10 * 60_000

        /** Why a container waits, when waiting longer won't help. */
        export const STUCK_REASONS: ReadonlySet<string> = new Set([
            "ErrImagePull",
            "ImagePullBackOff",
            "ErrImageNeverPull",
            "InvalidImageName",
            "CreateContainerConfigError",
            "CreateContainerError",
        ])

        export namespace Container {

            export const Name = Kubernetes.Name.generateSchema("Pod.Container", "label", 63)
            export type  Name = z.infer<typeof Name>
        }
    }

    /**
     * One process run in a pod's container, in its working directory: stdin in, its exit and output back. A non-zero
     * exit is an answer, not a failure. Exec takes no environment: it's passed through `env KEY=value`.
     */
    export namespace Exec {

        export const DEFAULT_TIMEOUT_SECONDS = 120

        export const Request = z.object({
            command:        z.string().array().min(1),
            stdin:          z.string().nullable().default(null),
            env:            z.record(z.string(), z.string()).default({}),
            timeoutSeconds: z.number().int().positive().default(DEFAULT_TIMEOUT_SECONDS),
            timeoutScope:   z.enum(["connection", "process"]).optional(),
            maxOutputBytes: z.number().int().positive().optional(),
        })
        export type  Request = z.input<typeof Request>

        export const Result = z.object({
            exitCode:  z.number().int(),
            stdout:    z.string(),
            stderr:    z.string(),
            truncated: z.boolean(),
            timedOut:  z.boolean(),
        })
        export type  Result = z.infer<typeof Result>
    }

    /** Runs a pod to completion. Its pods carry its name as their `job-name` label, so a label's length bounds it. */
    export namespace Job {

        export const Name = Kubernetes.Name.generateSchema("Job", "label", 63)
        export type  Name = z.infer<typeof Name>
    }

    /** Keeps pods with stable names (`<name>-0`) and a volume each. Longer names break its pods' revision label. */
    /** A stable address in front of pods chosen by label: a NodePort one opens a port on every node. */
    export namespace Service {

        export const Name = Kubernetes.Name.generateSchema("Service", "label", 63)
        export type  Name = z.infer<typeof Name>
    }

    export namespace StatefulSet {

        export const Name = Kubernetes.Name.generateSchema("StatefulSet", "label", 52)
        export type  Name = z.infer<typeof Name>

        /**
         * A merge patch's body: only the fields to change — its annotations, its replicas, its pod template. With
         * `metadata.resourceVersion`, only if nobody changed it since.
         */
        export type Patch = {
            readonly metadata?: {
                readonly annotations?:     Record<string, string>
                readonly resourceVersion?: string
            }
            readonly spec?: {
                readonly replicas?: number
                readonly template?: object      // a pod template, as Kubernetes' API takes it
            }
        }
    }

    /** Keeps one pod on every node. */
    export namespace DaemonSet {

        export const Name = Kubernetes.Name.generateSchema("DaemonSet", "label", 52)
        export type  Name = z.infer<typeof Name>
    }

    /** A namespace's request for storage, bound to a volume; pods mount the claim. */
    export namespace PersistentVolumeClaim {

        export const Name = Kubernetes.Name.generateSchema("PersistentVolumeClaim", "subdomain", 253)
        export type  Name = z.infer<typeof Name>
    }
}
