import { PassThrough, Readable } from 'node:stream';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as k8s from '@kubernetes/client-node';
import type { z } from 'zod';
import { System } from '@quarry/shared/server/system';
import { Kubernetes } from '../../domain/kubernetes';

import Job                   = Kubernetes.Job;
import PersistentVolumeClaim = Kubernetes.PersistentVolumeClaim;
import Pod                   = Kubernetes.Pod;
import StatefulSet           = Kubernetes.StatefulSet;


/** Where every object lives. */
const NAMESPACE = process.env.KUBES_NAMESPACE ?? Kubernetes.DEFAULT_NAMESPACE;

/** The kubeconfig's context to use; its current one if unset (Docker Desktop's: `docker-desktop`). */
const CONTEXT = process.env.KUBES_CONTEXT;





// Kubernetes' API, in one namespace: StatefulSets, Jobs, PersistentVolumeClaims and pods, as objects the caller builds;
// waiting for pods; exec. Knows nothing of what its callers keep in them. Kubernetes' verbs, with one difference: a create
// answers null when an object by that name exists already, where Kubernetes answers 409.
@Injectable()
export class KubernetesService implements OnModuleInit {

    private readonly log = System.log.withContext('Kubernetes');

    private readonly config = getKubeConfig();
    private readonly core   = this.config.makeApiClient(k8s.CoreV1Api);
    private readonly apps   = this.config.makeApiClient(k8s.AppsV1Api);
    private readonly batch  = this.config.makeApiClient(k8s.BatchV1Api);
    private readonly execs  = new k8s.Exec(this.config);



    // Kubernetes may be off (unchecked in Docker Desktop): the server still starts, without it.
    public async onModuleInit(): Promise<void> {
        try {
            await this.ensureNamespace();
        }
        catch (error) {
            this.log.warning("Kubernetes isn't reachable", { context: this.config.getCurrentContext(), error: getMessage(error) });
        }
    }



    public readonly statefulSet = {

        get: async (name: StatefulSet.Name): Promise<k8s.V1StatefulSet | null> => {
            try {
                return await this.apps.readNamespacedStatefulSet({ name, namespace: NAMESPACE });
            }
            catch (error) {
                if (isHttpStatus(error, 404))
                    return null;

                throw error;
            }
        },

        /** Those with all of these labels. */
        list: async (labels: Record<string, string>): Promise<k8s.V1StatefulSet[]> => {

            const labelSelector = Object.entries(labels)
                .map(([key, value]) => `${key}=${value}`)
                .join(',');

            const list = await this.apps.listNamespacedStatefulSet({ namespace: NAMESPACE, labelSelector });

            return list.items;
        },

        create: async (body: k8s.V1StatefulSet): Promise<k8s.V1StatefulSet | null> => {
            try {
                return await this.apps.createNamespacedStatefulSet({ namespace: NAMESPACE, body });
            }
            catch (error) {
                if (isHttpStatus(error, 409))
                    return null;

                throw error;
            }
        },

        /** A merge patch. With `metadata.resourceVersion` in it, only if nobody changed it since: false if somebody did. */
        patch: async (name: StatefulSet.Name, patch: StatefulSet.Patch): Promise<boolean> => {
            try {
                await this.apps.patchNamespacedStatefulSet(
                    { name, namespace: NAMESPACE, body: patch },
                    k8s.setHeaderOptions('Content-Type', k8s.PatchStrategy.MergePatch),
                );

                return true;
            }
            catch (error) {
                if (patch.metadata?.resourceVersion && isHttpStatus(error, 409))
                    return false;

                throw error;
            }
        },

        scale: async (name: StatefulSet.Name, replicas: number): Promise<void> => {
            await this.apps.patchNamespacedStatefulSetScale(
                { name, namespace: NAMESPACE, body: { spec: { replicas } } },
                k8s.setHeaderOptions('Content-Type', k8s.PatchStrategy.MergePatch),
            );
        },
    };



    public readonly persistentVolumeClaim = {

        create: async (body: k8s.V1PersistentVolumeClaim): Promise<k8s.V1PersistentVolumeClaim | null> => {
            try {
                return await this.core.createNamespacedPersistentVolumeClaim({ namespace: NAMESPACE, body });
            }
            catch (error) {
                if (isHttpStatus(error, 409))
                    return null;

                throw error;
            }
        },

        delete: async (name: PersistentVolumeClaim.Name): Promise<void> => {
            try {
                await this.core.deleteNamespacedPersistentVolumeClaim({ name, namespace: NAMESPACE });
            }
            catch (error) {
                if (!isHttpStatus(error, 404))
                    throw error;
            }
        },
    };



    public readonly job = {

        create: async (body: k8s.V1Job): Promise<k8s.V1Job | null> => {
            try {
                return await this.batch.createNamespacedJob({ namespace: NAMESPACE, body });
            }
            catch (error) {
                if (isHttpStatus(error, 409))
                    return null;

                throw error;
            }
        },

        /** With its pods, at once. */
        delete: async (name: Job.Name): Promise<void> => {
            try {
                await this.batch.deleteNamespacedJob({ name, namespace: NAMESPACE, propagationPolicy: 'Background', gracePeriodSeconds: 0 });
            }
            catch (error) {
                if (!isHttpStatus(error, 404))
                    throw error;
            }
        },

        /** Its pod, once the Job controller has created it. */
        getPodName: async (name: Job.Name): Promise<Pod.Name> => {

            const deadline = Date.now() + Pod.READY_TIMEOUT_MS;

            while (Date.now() < deadline) {
                const pods = await this.core.listNamespacedPod({ namespace: NAMESPACE, labelSelector: `job-name=${name}` });

                if (pods.items.length > 0)
                    return Pod.Name.parse(pods.items[0].metadata!.name);

                await sleep(Kubernetes.POLL_MS);
            }

            throw new Error(`The Job ${name} created no pod`);
        },
    };



    public readonly pod = {

        /** Running, its containers started. Fails at once on what waiting won't fix (no such image), else after the timeout. */
        waitForReady: async (name: Pod.Name): Promise<void> => {

            const deadline = Date.now() + Pod.READY_TIMEOUT_MS;

            while (Date.now() < deadline) {
                const pod = await this.getPod(name);

                if (pod && isReady(pod))
                    return;

                const stuck = pod && getStuckReason(pod);

                if (stuck)
                    throw new Error(`The pod ${name} can't start: ${stuck}`);

                await sleep(Kubernetes.POLL_MS);
            }

            throw new Error(`The pod ${name} wasn't ready after ${Pod.READY_TIMEOUT_MS / 60_000} minutes (no room on a node, or still pulling its image)`);
        },

        waitForGone: async (name: Pod.Name): Promise<void> => {

            const deadline = Date.now() + Pod.READY_TIMEOUT_MS;

            while (Date.now() < deadline) {
                if (!(await this.getPod(name)))
                    return;

                await sleep(Kubernetes.POLL_MS);
            }

            throw new Error(`The pod ${name} didn't stop`);
        },

        /** Only exec itself failing (timed out, no such pod) throws: a non-zero exit is a result. */
        exec: (
            name:      Pod.Name,
            container: Pod.Container.Name,
            request:   z.output<typeof Pod.Container.Exec.Request>,
        ): Promise<Pod.Container.Exec.Result> => {

            const { command, stdin, env, timeoutSeconds } = request;

            const assignments = Object.entries(env).map(([key, value]) => `${key}=${value}`);
            const full        = assignments.length > 0 ? ['env', ...assignments, ...command] : command;

            return new Promise((resolve, reject) => {
                const stdout = collect();
                const stderr = collect();

                let socket: { close(): void } | undefined;

                const timer = setTimeout(() => {
                    socket?.close();
                    reject(new Error(`exec: timed out after ${timeoutSeconds} s`));
                }, timeoutSeconds * 1000);

                const onStatus = (status: k8s.V1Status) => {
                    clearTimeout(timer);

                    const exitCode = getExitCode(status);

                    if (exitCode === null)
                        return reject(new Error(`exec: ${status.message ?? status.reason ?? 'failed'}`));

                    resolve({ exitCode, stdout: stdout.text(), stderr: stderr.text() });
                };

                const input = stdin === null ? null : Readable.from([stdin]);

                this.execs.exec(NAMESPACE, name, container, full, stdout.stream, stderr.stream, input, false, onStatus)
                    .then(
                        (opened) => { socket = opened; },
                        (error)  => { clearTimeout(timer); reject(error); },
                    );
            });
        },
    };



    private async getPod(name: Pod.Name): Promise<k8s.V1Pod | null> {
        try {
            return await this.core.readNamespacedPod({ name, namespace: NAMESPACE });
        }
        catch (error) {
            if (isHttpStatus(error, 404))
                return null;

            throw error;
        }
    }



    private async ensureNamespace(): Promise<void> {
        try {
            await this.core.createNamespace({ body: { metadata: { name: NAMESPACE } } });

            this.log.info('Namespace created', { namespace: NAMESPACE });
        }
        catch (error) {
            if (!isHttpStatus(error, 409))
                throw error;
        }
    }
}



function getKubeConfig(): k8s.KubeConfig {

    const config = new k8s.KubeConfig();

    config.loadFromDefault();

    if (CONTEXT)
        config.setCurrentContext(CONTEXT);

    return config;
}



function isReady(pod: k8s.V1Pod): boolean {
    return pod.status?.conditions?.some(condition => condition.type === 'Ready' && condition.status === 'True') ?? false;
}



function getStuckReason(pod: k8s.V1Pod): string | null {

    if (pod.status?.phase === 'Failed')
        return pod.status.message ?? pod.status.reason ?? 'failed';

    for (const container of pod.status?.containerStatuses ?? []) {
        const waiting = container.state?.waiting;

        if (waiting?.reason && Pod.STUCK_REASONS.has(waiting.reason))
            return `${waiting.reason}: ${waiting.message ?? ''}`.trim();
    }

    return null;
}



// Success: 0. A non-zero exit: its code. Anything else is exec failing, not the command.
function getExitCode(status: k8s.V1Status): number | null {

    if (status.status === 'Success')
        return 0;

    if (status.reason !== 'NonZeroExitCode')
        return null;

    const cause = status.details?.causes?.find(c => c.reason === 'ExitCode');

    return cause?.message ? Number(cause.message) : null;
}



function collect(): { stream: PassThrough; text(): string } {

    const stream = new PassThrough();
    const chunks: Buffer[] = [];

    stream.on('data', (chunk: Buffer) => chunks.push(chunk));

    return { stream, text: () => Buffer.concat(chunks).toString('utf8') };
}



function isHttpStatus(error: unknown, code: number): boolean {
    return error instanceof k8s.ApiException && error.code === code;
}



function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}



function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}
