import { createHash, randomBytes } from 'node:crypto';
import { Injectable, InternalServerErrorException, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type * as k8s from '@kubernetes/client-node';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Kubernetes, Kubes } from '@quarry/shared/domain';
import { KubernetesService, type ExecStream } from './services/kubernetes/kubernetes.service';
import { CONTAINER, ENVIRON_LABELS, getEnvironPodName, getJob, getNodePortService, getSharedVolumeClaims, getStatefulSet, getWorkVolumeClaimName } from './manifests';

import Environ = Kubes.Environ;
import Job     = Kubes.Job;
import Spec    = Kubes.Spec;

/** What a patch to an environ's StatefulSet changes: Kubes' annotations by their short names, and its replicas. */
type StatefulSetChanges = Partial<Record<keyof typeof Environ.ANNOTATIONS, string>> & {
    readonly replicas?:        number;
    readonly resourceVersion?: string;      // only if nobody changed it since
};



// Kubes, as other applications use it: containers on Kubernetes. Only services keep them, never users: the owner is the
// calling service (`Principal.SELF('data-connection')`). An environ is a StatefulSet found by its owner's key,
// materialized the first time (its files written to its own volume, its setup run), scaled to zero after its idle
// minutes without an exec and woken by the next. It follows its owner's spec: materialized again, from an empty
// volume, when what it's made from changes. A job is a Job for one piece of work: its owner holds the handle and
// deletes it when done; Kubernetes ends it once its lifetime has passed. Kubernetes is KubernetesService's.
//
//   environ.ensure       the owner's environ with that key, running when it returns: ready for an exec
//   environ.exec         one process in it, woken first if it sleeps: stdin in, exit and output back
//   environ.getAddress   where one of its ports is reached from outside the cluster
//   environ.get          the handle of the owner's environ with that key, without asking Kubernetes
//   environ.touch        used now: the idle sweep counts from here
//   environ.restart      its pod replaced with a new one from its template, its volume kept
//   job.create           a new one, materialized when it returns: ready for an exec
//   job.exec             one process in it
//   job.delete           gone, with whatever still runs in it
@Injectable()
export class KubesService implements OnModuleInit, OnModuleDestroy {

    public readonly environ: EnvironMethods;
    public readonly job:     JobMethods;

    private idleSweep: ReturnType<typeof setInterval> | undefined;

    constructor(
        kubernetes: KubernetesService,
    ) {
        this.environ = new EnvironMethods(kubernetes);
        this.job     = new JobMethods(kubernetes);
    }



    public onModuleInit(): void {
        this.idleSweep = setInterval(() => void this.environ.sleepIdle(), Environ.IDLE_SWEEP_INTERVAL_MS);
    }



    public onModuleDestroy(): void {
        clearInterval(this.idleSweep);
    }
}



/** Environs: StatefulSets kept by their owner's key, materialized once, asleep when idle. */
export class EnvironMethods {

    private readonly log = System.log.withContext('Kubes.Environ');

    constructor(
        private readonly kubernetes: KubernetesService,
    ) {}


    /** Whoever creates it materializes it; anyone arriving while it's being materialized waits for them. */
    public async ensure(principal: Principal.Service, key: Environ.Key, spec: Spec.Environ): Promise<Environ> {

        const environ  = getEnvironHandle(getOwner(principal), key);
        const specHash = await Spec.Environ.getHash(spec);

        const statefulSet = await this.kubernetes.statefulSet.get(environ.name);

        if (!statefulSet)
            return this.place(environ, spec, specHash);

        switch (getState(statefulSet)) {
            case 'creating': return this.waitFor(environ);
            case 'failed':   return this.rematerialize(environ, statefulSet, spec, specHash);
            case 'ready':    return this.reconcile(environ, statefulSet, spec, specHash);
        }
    }


    /** Woken first if it sleeps. A non-zero exit is a result; only exec itself failing throws. */
    public async exec(principal: Principal.Service, environ: Environ, request: Kubernetes.Exec.Request): Promise<Kubernetes.Exec.Result> {

        await this.wake(environ);

        return this.kubernetes.pod.exec(getEnvironPodName(environ), CONTAINER, Kubernetes.Exec.Request.parse(request));
    }


    /** A port its spec exposes. The same while it sleeps and wakes. */
    public async getAddress(principal: Principal.Service, environ: Environ, port: number): Promise<Environ.Address> {

        const serviceName = Kubernetes.Service.Name.parse(environ.name);

        const address = await this.kubernetes.service.getNodeAddress(serviceName, port);

        if (!address)
            throw new NotFoundException(`Port ${port} isn't exposed`);

        return address;
    }


    /** The same owner and key always name the same environ: whether it exists is `ensure`'s to find out. */
    public get(principal: Principal.Service, key: Environ.Key): Environ {
        return getEnvironHandle(getOwner(principal), key);
    }


    public async touch(principal: Principal.Service, environ: Environ): Promise<void> {
        await this.patchStatefulSet(environ.name, { lastActiveAt: new Date().toISOString() });
    }


    /** A new pod from its template (a rebuilt image, a wedged process), on the same volume: ready when it returns. */
    public async restart(principal: Principal.Service, environ: Environ): Promise<void> {

        await this.patchStatefulSet(environ.name, { replicas: 0 });
        await this.kubernetes.pod.waitForGone(getEnvironPodName(environ));
        await this.wake(environ);

        this.log.info('Environ restarted', { name: environ.name, key: environ.key });
    }


    /**
     * Running, and quiet for longer than its idle minutes: scaled to zero, its volume kept. One failing is logged and
     * tried again on the next sweep; Kubernetes being off is skipped quietly.
     */
    public async sleepIdle(): Promise<void> {

        let statefulSets: k8s.V1StatefulSet[];

        try {
            statefulSets = await this.kubernetes.statefulSet.list(ENVIRON_LABELS);
        }
        catch {
            return;
        }

        for (const statefulSet of statefulSets) {
            if (!isIdle(statefulSet))
                continue;

            const name = Kubernetes.StatefulSet.Name.parse(statefulSet.metadata!.name);

            try {
                await this.patchStatefulSet(name, { replicas: 0 });

                this.log.info('Environ asleep (idle)', { name, key: getAnnotation(statefulSet, Environ.ANNOTATIONS.key) });
            }
            catch (error) {
                this.log.warning('Putting an idle environ to sleep failed', { name, error: getMessage(error) });
            }
        }
    }


    // Another request that created it first is materializing it: wait for that one.
    private async place(environ: Environ, spec: Spec.Environ, specHash: string): Promise<Environ> {

        await ensureSharedVolumes(this.kubernetes, spec);

        const created = await this.kubernetes.statefulSet.create(getStatefulSet(environ, spec, specHash));

        if (!created)
            return this.waitFor(environ);

        await this.expose(environ, spec);

        return this.materialize(environ, spec);
    }


    // Its pod: its files written to its volume, its setup run there. `ready` once done; `failed`, with the reason, if not.
    private async materialize(environ: Environ, spec: Spec.Environ): Promise<Environ> {

        const podName = getEnvironPodName(environ);

        try {
            await this.kubernetes.pod.waitForReady(podName);
            await writeSpecFiles(this.kubernetes, podName, spec);
            await runSetup(this.kubernetes, podName, spec);
        }
        catch (error) {
            const message = getMessage(error);

            await this.patchStatefulSet(environ.name, { state: 'failed', failure: message.slice(-2000) });

            throw new InternalServerErrorException(`Materializing the environ failed: ${message}`);
        }

        await this.patchStatefulSet(environ.name, { state: 'ready', failure: '' });

        this.log.info('Environ materialized', { name: environ.name, owner: environ.owner, key: environ.key });

        return environ;
    }


    // A ready one, brought to its spec: materialized again if what it's made from changed, its idle minutes updated if
    // only they did, then woken if it sleeps.
    private async reconcile(environ: Environ, statefulSet: k8s.V1StatefulSet, spec: Spec.Environ, specHash: string): Promise<Environ> {

        if (getAnnotation(statefulSet, Environ.ANNOTATIONS.specHash) !== specHash)
            return this.rematerialize(environ, statefulSet, spec, specHash);

        if (getAnnotation(statefulSet, Environ.ANNOTATIONS.idleMinutes) !== String(spec.idleMinutes))
            await this.patchStatefulSet(environ.name, { idleMinutes: String(spec.idleMinutes) });

        await this.wake(environ);

        return environ;
    }


    // Claimed first: if another request claimed it, that one is materializing it, so wait. Then purged, and made again
    // from an empty volume with the new spec: its StatefulSet applied as it now should be (one replica, the new template),
    // its ports exposed again.
    private async rematerialize(environ: Environ, statefulSet: k8s.V1StatefulSet, spec: Spec.Environ, specHash: string): Promise<Environ> {

        const { resourceVersion } = statefulSet.metadata!;

        const claimed = await this.patchStatefulSet(environ.name, { state: 'creating', resourceVersion });

        if (!claimed)
            return this.waitFor(environ);

        await this.purge(environ);
        await ensureSharedVolumes(this.kubernetes, spec);

        await this.kubernetes.statefulSet.apply(getStatefulSet(environ, spec, specHash));

        const serviceName = Kubernetes.Service.Name.parse(environ.name);

        await this.kubernetes.service.delete(serviceName);
        await this.expose(environ, spec);

        return this.materialize(environ, spec);
    }


    // Its pod stopped and its volume deleted: its next pod starts from an empty directory. Its StatefulSet is kept.
    private async purge(environ: Environ): Promise<void> {
        await this.patchStatefulSet(environ.name, { replicas: 0 });
        await this.kubernetes.pod.waitForGone(getEnvironPodName(environ));
        await this.kubernetes.persistentVolumeClaim.delete(getWorkVolumeClaimName(environ));
    }


    // Its pod running, and its last activity now: the idle sweep counts from here.
    private async wake(environ: Environ): Promise<void> {

        const statefulSet = await this.kubernetes.statefulSet.get(environ.name);

        if (!statefulSet)
            throw new NotFoundException('Not found');

        if (statefulSet.spec?.replicas === 0)
            this.log.info('Environ woken', { name: environ.name, key: environ.key });

        await this.patchStatefulSet(environ.name, { lastActiveAt: new Date().toISOString(), replicas: 1 });
        await this.kubernetes.pod.waitForReady(getEnvironPodName(environ));
    }


    // Until the request materializing it has finished: ready, or failed with its reason.
    private async waitFor(environ: Environ): Promise<Environ> {

        const deadline = Date.now() + Environ.WAIT_TIMEOUT_MS;

        while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, Environ.WAIT_POLL_MS));

            const statefulSet = (await this.kubernetes.statefulSet.get(environ.name))!;

            if (getState(statefulSet) === 'ready') {
                await this.wake(environ);

                return environ;
            }

            if (getState(statefulSet) === 'failed')
                throw new InternalServerErrorException(`Materializing the environ failed: ${getAnnotation(statefulSet, Environ.ANNOTATIONS.failure)}`);
        }

        throw new InternalServerErrorException('Materializing the environ took too long');
    }


    // A merge patch: false if a `resourceVersion` was given and somebody changed it since.
    private async patchStatefulSet(name: Kubernetes.StatefulSet.Name, changes: StatefulSetChanges): Promise<boolean> {

        const { replicas, resourceVersion, ...short } = changes;

        const annotations = Object.fromEntries(Object.entries(short)
            .map(([key, value]) => [Environ.ANNOTATIONS[key as keyof typeof Environ.ANNOTATIONS], value]));

        return this.kubernetes.statefulSet.patch(name, {
            metadata: { annotations, resourceVersion },
            spec:     replicas === undefined ? undefined : { replicas },
        });
    }


    // Its spec's ports, behind a NodePort Service: none if it has none.
    private async expose(environ: Environ, spec: Spec.Environ): Promise<void> {

        if (spec.ports.length === 0)
            return;

        await this.kubernetes.service.create(getNodePortService(environ, spec));
    }
}



/** Jobs: a Job and its one pod, for one piece of work. */
export class JobMethods {

    constructor(
        private readonly kubernetes: KubernetesService,
    ) {}


    public async create(principal: Principal.Service, spec: Spec.Job): Promise<Job> {

        const owner = getOwner(principal);
        const name  = Kubernetes.Job.Name.parse(`kubes-job-${randomBytes(8).toString('hex')}`);

        try {
            await ensureSharedVolumes(this.kubernetes, spec);
            await this.kubernetes.job.create(getJob(name, owner, spec));

            const podName = await this.kubernetes.job.getPodName(name);

            await this.kubernetes.pod.waitForReady(podName);
            await writeSpecFiles(this.kubernetes, podName, spec);
            await runSetup(this.kubernetes, podName, spec);

            return { name, podName, owner };
        }
        catch (error) {
            await this.kubernetes.job.delete(name).catch(() => undefined);

            throw new InternalServerErrorException(`Materializing the job failed: ${getMessage(error)}`);
        }
    }


    /** A non-zero exit is a result; only exec itself failing throws. */
    public async exec(principal: Principal.Service, job: Job, request: Kubernetes.Exec.Request): Promise<Kubernetes.Exec.Result> {
        return this.kubernetes.pod.exec(job.podName, CONTAINER, Kubernetes.Exec.Request.parse(request));
    }


    /** A process left running: what it prints comes as it's printed (`lines`), for a conversation over its stdio. */
    public async stream(principal: Principal.Service, job: Job, command: string[]): Promise<ExecStream> {
        return this.kubernetes.pod.stream(job.podName, CONTAINER, command);
    }


    public async delete(principal: Principal.Service, job: Job): Promise<void> {
        await this.kubernetes.job.delete(job.name);
    }
}



// Each made by the first pod to mount it: an existing one is kept as it is.
async function ensureSharedVolumes(kubernetes: KubernetesService, spec: Spec.Base): Promise<void> {
    for (const claim of getSharedVolumeClaims(spec))
        await kubernetes.persistentVolumeClaim.create(claim);
}



// Each written through exec, its folders made first: Kubernetes has no copy, and exec passes stdin through whole.
async function writeSpecFiles(kubernetes: KubernetesService, podName: Kubernetes.Pod.Name, spec: Spec.Base): Promise<void> {
    for (const [path, contents] of Object.entries(spec.files)) {
        const result = await kubernetes.pod.exec(podName, CONTAINER, {
            command:        ['sh', '-c', 'mkdir -p "$(dirname "$1")" && cat > "$1"', 'sh', path],
            stdin:          contents,
            env:            {},
            timeoutSeconds: Kubernetes.Exec.DEFAULT_TIMEOUT_SECONDS,
        });

        if (result.exitCode !== 0)
            throw new Error(`Writing ${path} exited ${result.exitCode}: ${result.stderr.trim().slice(-2000)}`);
    }
}



async function runSetup(kubernetes: KubernetesService, podName: Kubernetes.Pod.Name, spec: Spec.Base): Promise<void> {
    for (const command of spec.setup) {
        const result = await kubernetes.pod.exec(podName, CONTAINER, {
            command,
            stdin:          null,
            env:            {},
            timeoutSeconds: Spec.SETUP_TIMEOUT_SECONDS,
        });

        if (result.exitCode !== 0)
            throw new Error(`${command.join(' ')} exited ${result.exitCode}: ${result.stderr.trim().slice(-2000)}`);
    }
}



// The calling service: what scopes its environs' keys, and labels everything it keeps.
function getOwner(principal: Principal.Service): Kubes.Owner {
    return Kubes.Owner.parse(principal.reason);
}



// The same owner and key always name the same StatefulSet: finding it needs no record of its own.
function getEnvironHandle(owner: Kubes.Owner, key: Environ.Key): Environ {

    const digest = createHash('sha256').update(`${owner}\0${key}`).digest('hex');

    return {
        name: Kubernetes.StatefulSet.Name.parse(`kubes-environ-${digest.slice(0, 24)}`),
        key,
        owner,
    };
}



function getState(statefulSet: k8s.V1StatefulSet): Environ.State {
    return Environ.State.parse(getAnnotation(statefulSet, Environ.ANNOTATIONS.state));
}



function getAnnotation(statefulSet: k8s.V1StatefulSet, name: string): string | undefined {
    return statefulSet.metadata?.annotations?.[name];
}



function isIdle(statefulSet: k8s.V1StatefulSet): boolean {

    if (statefulSet.spec?.replicas === 0 || getState(statefulSet) !== 'ready')
        return false;

    const idleMinutes  = Number(getAnnotation(statefulSet, Environ.ANNOTATIONS.idleMinutes));
    const lastActiveAt = Date.parse(getAnnotation(statefulSet, Environ.ANNOTATIONS.lastActiveAt) ?? '');

    return Date.now() - lastActiveAt > idleMinutes * 60_000;
}



function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
