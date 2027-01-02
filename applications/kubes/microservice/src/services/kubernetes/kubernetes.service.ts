import * as readline from 'node:readline';
import { PassThrough, Readable, type Writable } from 'node:stream';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as k8s from '@kubernetes/client-node';
import type { z } from 'zod';
import { Kubernetes } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Env } from '../../domain/env';
import { OnHttpStatus } from './decorators';
import { collect, getExitCode, getKubeConfig, getLabelSelector, getMessage, getStuckReason, isReady, sleep } from './utils';

import DaemonSet             = Kubernetes.DaemonSet;
import Exec                  = Kubernetes.Exec;
import Job                   = Kubernetes.Job;
import PersistentVolumeClaim = Kubernetes.PersistentVolumeClaim;
import Pod                   = Kubernetes.Pod;
import Service               = Kubernetes.Service;
import StatefulSet           = Kubernetes.StatefulSet;

// Leave time for the container to report the process exit before closing its exec stream.
const EXEC_GRACE_SECONDS = 5;
const SIGKILL_EXIT_CODE  = 137;
const TIMEOUT_EXIT_CODE  = 124;

const MERGE_PATCH = k8s.setHeaderOptions('Content-Type', k8s.PatchStrategy.MergePatch);
const APPLY_PATCH = k8s.setHeaderOptions('Content-Type', k8s.PatchStrategy.ServerSideApply);

/**
 * A process running in a pod, as it runs: its stdin to write to, its stdout's and its stderr's lines as they're
 * printed, its exit.
 */
export interface ExecStream {
    readonly stdin:  Writable;
    readonly lines:  AsyncIterable<string>;
    readonly stderr: AsyncIterable<string>;
    readonly exited: Promise<number>;
    close(): void;
}

/** Who Kubes' server-side applies are from: Kubes owns its objects outright, so its applies take every field they set. */
const FIELD_MANAGER = 'quarry-kubes';



// Kubernetes' API, in Kubes' namespace: an object per kind — StatefulSets, DaemonSets, PersistentVolumeClaims, Services,
// Jobs, pods — taking and returning Kubernetes' own objects, which the caller builds. Knows nothing of what its callers keep in them.
// Kubernetes' verbs, with one difference: what Kubernetes answers with an expected status (a create's 409, a get's 404)
// comes back as a value (@OnHttpStatus), not an error.
@Injectable()
export class KubernetesService implements OnModuleInit {

    private readonly log = System.log.withContext('Kubernetes');

    private readonly config = getKubeConfig();
    private readonly core   = this.config.makeApiClient(k8s.CoreV1Api);
    private readonly apps   = this.config.makeApiClient(k8s.AppsV1Api);
    private readonly batch  = this.config.makeApiClient(k8s.BatchV1Api);

    public readonly statefulSet           = new StatefulSetMethods(this.apps);
    public readonly daemonSet             = new DaemonSetMethods(this.apps);
    public readonly persistentVolumeClaim = new PersistentVolumeClaimMethods(this.core);
    public readonly service               = new ServiceMethods(this.core);
    public readonly job                   = new JobMethods(this.batch, this.core);
    public readonly pod                   = new PodMethods(this.core, new k8s.Exec(this.config));



    // Kubernetes may be off (unchecked in Docker Desktop): the server still starts, without it.
    public async onModuleInit(): Promise<void> {
        try {
            await this.createNamespace();
        }
        catch (error) {
            const context = this.config.getCurrentContext();

            this.log.warning("Kubernetes isn't reachable", { context, error: getMessage(error) });
        }
    }



    @OnHttpStatus(409, undefined)
    private async createNamespace(): Promise<void> {

        await this.core.createNamespace({ body: { metadata: { name: Env.NAMESPACE } } });

        this.log.info('Namespace created', { namespace: Env.NAMESPACE });
    }
}



/** StatefulSets, in Kubes' namespace. */
export class StatefulSetMethods {

    constructor(
        private readonly apps: k8s.AppsV1Api,
    ) {}



    @OnHttpStatus(404, null)
    public async get(name: StatefulSet.Name): Promise<k8s.V1StatefulSet | null> {
        return this.apps.readNamespacedStatefulSet({ name, namespace: Env.NAMESPACE });
    }



    // Those with all of these labels.
    public async list(labels: Record<string, string>): Promise<k8s.V1StatefulSet[]> {

        const list = await this.apps.listNamespacedStatefulSet({
            namespace:     Env.NAMESPACE,
            labelSelector: getLabelSelector(labels),
        });

        return list.items;
    }



    @OnHttpStatus(409, null)
    public async create(body: k8s.V1StatefulSet): Promise<k8s.V1StatefulSet | null> {
        return this.apps.createNamespacedStatefulSet({ namespace: Env.NAMESPACE, body });
    }



    // A merge patch. With `metadata.resourceVersion` in it, only if nobody changed it since: false if somebody did.
    @OnHttpStatus(409, false)
    public async patch(name: StatefulSet.Name, patch: StatefulSet.Patch): Promise<boolean> {

        await this.apps.patchNamespacedStatefulSet({ name, namespace: Env.NAMESPACE, body: patch }, MERGE_PATCH);

        return true;
    }



    // Its pod with it, and its volumes from its claim template, as its retention policy says. Gone already is fine.
    @OnHttpStatus(404, undefined)
    public async delete(name: StatefulSet.Name): Promise<void> {
        await this.apps.deleteNamespacedStatefulSet({ name, namespace: Env.NAMESPACE });
    }



    // Server-side apply: the whole object as it should be. Created, or updated to match: only what differs changes.
    public async apply(body: k8s.V1StatefulSet): Promise<k8s.V1StatefulSet> {
        return this.apps.patchNamespacedStatefulSet(
            { name: body.metadata!.name!, namespace: Env.NAMESPACE, body, fieldManager: FIELD_MANAGER, force: true },
            APPLY_PATCH,
        );
    }
}



/** DaemonSets, in Kubes' namespace. */
export class DaemonSetMethods {

    constructor(
        private readonly apps: k8s.AppsV1Api,
    ) {}



    public async get(name: DaemonSet.Name): Promise<k8s.V1DaemonSet> {
        return this.apps.readNamespacedDaemonSet({ name, namespace: Env.NAMESPACE });
    }



    // Server-side apply, as a StatefulSet's.
    public async apply(body: k8s.V1DaemonSet): Promise<k8s.V1DaemonSet> {
        return this.apps.patchNamespacedDaemonSet(
            { name: body.metadata!.name!, namespace: Env.NAMESPACE, body, fieldManager: FIELD_MANAGER, force: true },
            APPLY_PATCH,
        );
    }
}



/** PersistentVolumeClaims, in Kubes' namespace. */
export class PersistentVolumeClaimMethods {

    constructor(
        private readonly core: k8s.CoreV1Api,
    ) {}



    @OnHttpStatus(409, null)
    public async create(body: k8s.V1PersistentVolumeClaim): Promise<k8s.V1PersistentVolumeClaim | null> {
        return this.core.createNamespacedPersistentVolumeClaim({ namespace: Env.NAMESPACE, body });
    }



    @OnHttpStatus(404, undefined)
    public async delete(name: PersistentVolumeClaim.Name): Promise<void> {
        await this.core.deleteNamespacedPersistentVolumeClaim({ name, namespace: Env.NAMESPACE });
    }
}



/** Kubernetes Service objects (not Nest services), in Kubes' namespace: stable addresses in front of pods. */
export class ServiceMethods {

    constructor(
        private readonly core: k8s.CoreV1Api,
    ) {}



    @OnHttpStatus(404, null)
    public async get(name: Service.Name): Promise<k8s.V1Service | null> {
        return this.core.readNamespacedService({ name, namespace: Env.NAMESPACE });
    }



    @OnHttpStatus(409, null)
    public async create(body: k8s.V1Service): Promise<k8s.V1Service | null> {
        return this.core.createNamespacedService({ namespace: Env.NAMESPACE, body });
    }



    @OnHttpStatus(404, undefined)
    public async delete(name: Service.Name): Promise<void> {
        await this.core.deleteNamespacedService({ name, namespace: Env.NAMESPACE });
    }



    // Where a NodePort Service's port is reached from this server. Null if there's no such Service, or port.
    public async getNodeAddress(name: Service.Name, port: number): Promise<{ host: string; port: number } | null> {

        const service = await this.get(name);
        const exposed = service?.spec?.ports?.find(candidate => candidate.port === port);

        if (!exposed?.nodePort)
            return null;

        return { host: Env.NODE_HOST, port: exposed.nodePort };
    }
}



/** Jobs, in Kubes' namespace. */
export class JobMethods {

    constructor(
        private readonly batch: k8s.BatchV1Api,
        private readonly core:  k8s.CoreV1Api,
    ) {}



    @OnHttpStatus(409, null)
    public async create(body: k8s.V1Job): Promise<k8s.V1Job | null> {
        return this.batch.createNamespacedJob({ namespace: Env.NAMESPACE, body });
    }



    // With its pods, at once.
    @OnHttpStatus(404, undefined)
    public async delete(name: Job.Name): Promise<void> {
        await this.batch.deleteNamespacedJob({
            name,
            namespace:          Env.NAMESPACE,
            propagationPolicy:  'Background',
            gracePeriodSeconds: 0,
        });
    }



    // Its pod, once the Job controller has created it.
    public async getPodName(name: Job.Name): Promise<Pod.Name> {

        const deadline = Date.now() + Pod.READY_TIMEOUT_MS;

        while (Date.now() < deadline) {
            const pods = await this.core.listNamespacedPod({
                namespace:     Env.NAMESPACE,
                labelSelector: `job-name=${name}`,
            });

            if (pods.items.length > 0)
                return Pod.Name.parse(pods.items[0].metadata!.name);

            await sleep(Kubernetes.POLL_MS);
        }

        throw new Error(`The Job ${name} created no pod`);
    }
}



/** Pods, in Kubes' namespace: waiting for them, and running processes in them. */
export class PodMethods {

    public constructor(
        private readonly core:  k8s.CoreV1Api,
        private readonly execs: k8s.Exec,
    ) {}



    @OnHttpStatus(404, null)
    public async get(name: Pod.Name): Promise<k8s.V1Pod | null> {
        return this.core.readNamespacedPod({ name, namespace: Env.NAMESPACE });
    }



    // Those with all of these labels.
    public async list(labels: Record<string, string>): Promise<k8s.V1Pod[]> {

        const list = await this.core.listNamespacedPod({
            namespace:     Env.NAMESPACE,
            labelSelector: getLabelSelector(labels),
        });

        return list.items;
    }



    // Running, its containers started. Fails at once on what waiting won't fix (no such image), else after the timeout.
    public async waitForReady(name: Pod.Name): Promise<void> {

        const deadline = Date.now() + Pod.READY_TIMEOUT_MS;

        while (Date.now() < deadline) {
            const pod = await this.get(name);

            if (pod && isReady(pod))
                return;

            const stuck = pod && getStuckReason(pod);

            if (stuck)
                throw new Error(`The pod ${name} can't start: ${stuck}`);

            await sleep(Kubernetes.POLL_MS);
        }

        const minutes = Pod.READY_TIMEOUT_MS / 60_000;

        throw new Error(`The pod ${name} wasn't ready after ${minutes} minutes (no room on a node, or still pulling its image)`);
    }



    public async waitForGone(name: Pod.Name): Promise<void> {

        const deadline = Date.now() + Pod.READY_TIMEOUT_MS;

        while (Date.now() < deadline) {
            if (!(await this.get(name)))
                return;

            await sleep(Kubernetes.POLL_MS);
        }

        throw new Error(`The pod ${name} didn't stop`);
    }



    public exec(
        name:      Pod.Name,
        container: Pod.Container.Name,
        request:   z.output<typeof Exec.Request>,
    ): Promise<Exec.Result> {

        const { command, stdin, env, timeoutSeconds, timeoutScope, maxOutputBytes } = request;

        const assignments = Object.entries(env).map(([key, value]) => `${key}=${value}`);
        const executable  = assignments.length > 0 ? ['env', ...assignments, ...command] : command;

        const killProcess       = timeoutScope === 'process';
        const deadline          = performance.now() + timeoutSeconds * 1000;
        const connectionTimeout = killProcess ? timeoutSeconds + EXEC_GRACE_SECONDS : timeoutSeconds;

        // Closing the Kubernetes socket alone can leave a command running in a persistent environ.
        const argv = killProcess
            ? ['timeout', '--signal=KILL', String(timeoutSeconds), ...executable]
            : executable;

        return new Promise((resolve, reject) => {
            const stdout = collect(maxOutputBytes);
            const stderr = collect(maxOutputBytes);

            let socket: { close(): void } | undefined;

            const timer = setTimeout(() => {
                socket?.close();
                reject(new Error(`exec: timed out after ${connectionTimeout} s`));
            }, connectionTimeout * 1000);

            const onStatus = (status: k8s.V1Status) => {
                clearTimeout(timer);

                const exitCode = getExitCode(status);

                if (exitCode === null)
                    return reject(new Error(`exec: ${status.message ?? status.reason ?? 'failed'}`));

                // GNU timeout kills its own process group. An earlier SIGKILL still belongs to the command.
                const timedOut = killProcess && exitCode === SIGKILL_EXIT_CODE && performance.now() >= deadline;

                resolve({
                    exitCode:  timedOut ? TIMEOUT_EXIT_CODE : exitCode,
                    stdout:    stdout.text(),
                    stderr:    stderr.text(),
                    truncated: stdout.truncated || stderr.truncated,
                    timedOut,
                });
            };

            const input = stdin === null ? null : Readable.from([stdin]);

            this.execs.exec(Env.NAMESPACE, name, container, argv, stdout.stream, stderr.stream, input, false, onStatus)
                .then(
                    opened => {
                        socket = opened;
                    },
                    error => {
                        clearTimeout(timer);
                        reject(error);
                    },
                );
        });
    }



    // Its stdout's and its stderr's lines come as they're printed, and end when it exits, or the connection drops.
    // Its stderr also goes to the server's own, as a child process's would: a line nobody reads isn't lost.
    public async stream(name: Pod.Name, container: Pod.Container.Name, command: string[]): Promise<ExecStream> {

        const stdin  = new PassThrough();
        const stdout = new PassThrough();
        const stderr = new PassThrough();

        stderr.pipe(process.stderr, { end: false });

        let settle!: (exitCode: number) => void;
        let fail!:   (error: Error) => void;

        const exited = new Promise<number>((resolve, reject) => {
            settle = resolve;
            fail   = reject;
        });

        const onStatus = (status: k8s.V1Status) => {
            const exitCode = getExitCode(status);

            if (exitCode === null)
                fail(new Error(`exec: ${status.message ?? status.reason ?? 'failed'}`));
            else
                settle(exitCode);
        };

        const socket = await this.execs.exec(Env.NAMESPACE, name, container, command, stdout, stderr, stdin, false, onStatus);

        socket.on('close', () => {
            stdout.end();
            stderr.end();
            fail(new Error('exec: the connection closed'));
        });

        // Iterating from here on: readline drops the lines printed before someone iterates.
        return {
            stdin,
            lines:  readline.createInterface({ input: stdout, crlfDelay: Infinity })[Symbol.asyncIterator](),
            stderr: readline.createInterface({ input: stderr, crlfDelay: Infinity })[Symbol.asyncIterator](),
            exited,
            close:  () => socket.close(),
        };
    }
}
