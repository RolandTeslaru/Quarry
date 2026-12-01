import { createHash, randomBytes } from 'node:crypto';
import { Injectable, InternalServerErrorException, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type * as k8s from '@kubernetes/client-node';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Kubernetes, Kubes } from '@quarry/shared/domain';
import { KubernetesService } from './services/kubernetes/kubernetes.service';
import { CONTAINER, ENVIRON_LABELS, getEnvironPodName, getJob, getNodePortService, getServiceName, getSharedVolumeClaims, getStatefulSet, getStatefulSetTemplate, getWorkVolumeClaimName } from './manifests';

import Environ = Kubes.Environ;
import Job     = Kubes.Job;
import Spec    = Kubes.Spec;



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
//   job.create           a new one, materialized when it returns: ready for an exec
//   job.exec             one process in it
//   job.delete           gone, with whatever still runs in it
@Injectable()
export class KubesService implements OnModuleInit, OnModuleDestroy {

    private readonly log = System.log.withContext('Kubes');

    private idleSweep: ReturnType<typeof setInterval> | undefined;

    constructor(
        private readonly kubernetes: KubernetesService,
    ) {}



    public onModuleInit(): void {
        this.idleSweep = setInterval(() => void this.sleepIdleEnvirons(), Environ.IDLE_SWEEP_INTERVAL_MS);
    }



    public onModuleDestroy(): void {
        clearInterval(this.idleSweep);
    }



    public readonly environ = {

        /** Whoever creates it materializes it; anyone arriving while it's being materialized waits for them. */
        ensure: async (principal: Principal.Service, key: Environ.Key, spec: Spec.Environ): Promise<Environ> => {

            const environ  = getEnvironHandle(getOwner(principal), key);
            const specHash = await Spec.Environ.getHash(spec);

            const statefulSet = await this.kubernetes.statefulSet.get(environ.name);

            if (!statefulSet)
                return this.placeEnviron(environ, spec, specHash);

            switch (getState(statefulSet)) {
                case 'creating': return this.waitForEnviron(environ);
                case 'failed':   return this.rematerializeEnviron(environ, statefulSet, spec, specHash);
                case 'ready':    return this.reconcileEnviron(environ, statefulSet, spec, specHash);
            }
        },

        /** Woken first if it sleeps. A non-zero exit is a result; only exec itself failing throws. */
        exec: async (
            principal: Principal.Service,
            environ:   Environ,
            request:   Kubernetes.Exec.Request,
        ): Promise<Kubernetes.Exec.Result> => {


            await this.wakeEnviron(environ);

            return this.kubernetes.pod.exec(getEnvironPodName(environ), CONTAINER, Kubernetes.Exec.Request.parse(request));
        },

        /** A port its spec exposes. The same while it sleeps and wakes. */
        getAddress: async (principal: Principal.Service, environ: Environ, port: number): Promise<Environ.Address> => {


            const address = await this.kubernetes.service.getNodeAddress(getServiceName(environ), port);

            if (!address)
                throw new NotFoundException(`Port ${port} isn't exposed`);

            return address;
        },
    };



    public readonly job = {

        create: async (principal: Principal.Service, spec: Spec.Job): Promise<Job> => {

            const owner = getOwner(principal);
            const name  = Kubernetes.Job.Name.parse(`kubes-job-${randomBytes(8).toString('hex')}`);

            try {
                await this.ensureSharedVolumes(spec);
                await this.kubernetes.job.create(getJob(name, owner, spec));

                const podName = await this.kubernetes.job.getPodName(name);

                await this.kubernetes.pod.waitForReady(podName);
                await this.writeSpecFiles(podName, spec);
                await this.runSetup(podName, spec);

                return { name, podName, owner };
            }
            catch (error) {
                await this.kubernetes.job.delete(name).catch(() => undefined);

                throw new InternalServerErrorException(`Materializing the job failed: ${getMessage(error)}`);
            }
        },

        /** A non-zero exit is a result; only exec itself failing throws. */
        exec: async (
            principal: Principal.Service,
            job:       Job,
            request:   Kubernetes.Exec.Request,
        ): Promise<Kubernetes.Exec.Result> => {


            return this.kubernetes.pod.exec(job.podName, CONTAINER, Kubernetes.Exec.Request.parse(request));
        },

        delete: async (principal: Principal.Service, job: Job): Promise<void> => {


            await this.kubernetes.job.delete(job.name);
        },
    };



    // Another request that created it first is materializing it: wait for that one.
    private async placeEnviron(environ: Environ, spec: Spec.Environ, specHash: string): Promise<Environ> {

        await this.ensureSharedVolumes(spec);

        const created = await this.kubernetes.statefulSet.create(getStatefulSet(environ, spec, {
            [Environ.ANNOTATIONS.key]:          environ.key,
            [Environ.ANNOTATIONS.specHash]:     specHash,
            [Environ.ANNOTATIONS.state]:        'creating',
            [Environ.ANNOTATIONS.idleMinutes]:  String(spec.idleMinutes),
            [Environ.ANNOTATIONS.lastActiveAt]: new Date().toISOString(),
        }));

        if (!created)
            return this.waitForEnviron(environ);

        await this.exposeEnviron(environ, spec);

        return this.materializeEnviron(environ, spec);
    }



    // Its pod: its files written to its volume, its setup run there. `ready` once done; `failed`, with the reason, if not.
    private async materializeEnviron(environ: Environ, spec: Spec.Environ): Promise<Environ> {

        const podName = getEnvironPodName(environ);

        try {
            await this.kubernetes.pod.waitForReady(podName);
            await this.writeSpecFiles(podName, spec);
            await this.runSetup(podName, spec);
        }
        catch (error) {
            const message = getMessage(error);

            await this.setState(environ, 'failed', message);

            throw new InternalServerErrorException(`Materializing the environ failed: ${message}`);
        }

        await this.setState(environ, 'ready');

        this.log.info('Environ materialized', { name: environ.name, owner: environ.owner, key: environ.key });

        return environ;
    }



    // A ready one, brought to its spec: materialized again if what it's made from changed, its idle minutes updated if
    // only they did, then woken if it sleeps.
    private async reconcileEnviron(environ: Environ, statefulSet: k8s.V1StatefulSet, spec: Spec.Environ, specHash: string): Promise<Environ> {

        if (getAnnotation(statefulSet, Environ.ANNOTATIONS.specHash) !== specHash)
            return this.rematerializeEnviron(environ, statefulSet, spec, specHash);

        if (getAnnotation(statefulSet, Environ.ANNOTATIONS.idleMinutes) !== String(spec.idleMinutes))
            await this.annotate(environ, { [Environ.ANNOTATIONS.idleMinutes]: String(spec.idleMinutes) });

        await this.wakeEnviron(environ);

        return environ;
    }



    // From an empty volume, with the new spec: its pod stopped, its volume deleted, its template replaced, then started
    // again. Claimed first (`creating`, only if nobody changed it since it was read): another request that claimed it is
    // materializing it, so wait.
    private async rematerializeEnviron(environ: Environ, statefulSet: k8s.V1StatefulSet, spec: Spec.Environ, specHash: string): Promise<Environ> {

        const claimed = await this.kubernetes.statefulSet.patch(environ.name, {
            metadata: {
                annotations:     { [Environ.ANNOTATIONS.state]: 'creating' },
                resourceVersion: statefulSet.metadata!.resourceVersion,
            },
        });

        if (!claimed)
            return this.waitForEnviron(environ);

        await this.kubernetes.statefulSet.scale(environ.name, 0);
        await this.kubernetes.pod.waitForGone(getEnvironPodName(environ));
        await this.kubernetes.persistentVolumeClaim.delete(getWorkVolumeClaimName(environ));
        await this.ensureSharedVolumes(spec);

        await this.kubernetes.statefulSet.patch(environ.name, {
            metadata: {
                annotations: {
                    [Environ.ANNOTATIONS.specHash]:     specHash,
                    [Environ.ANNOTATIONS.idleMinutes]:  String(spec.idleMinutes),
                    [Environ.ANNOTATIONS.lastActiveAt]: new Date().toISOString(),
                },
            },
            spec: { template: getStatefulSetTemplate(environ, spec) },
        });

        await this.kubernetes.service.delete(getServiceName(environ));
        await this.exposeEnviron(environ, spec);

        await this.kubernetes.statefulSet.scale(environ.name, 1);

        return this.materializeEnviron(environ, spec);
    }



    // Its pod running, and its last activity now: the idle sweep counts from here.
    private async wakeEnviron(environ: Environ): Promise<void> {

        const statefulSet = await this.kubernetes.statefulSet.get(environ.name);

        if (!statefulSet)
            throw new NotFoundException('Not found');

        if (statefulSet.spec?.replicas === 0) {
            await this.kubernetes.statefulSet.scale(environ.name, 1);

            this.log.info('Environ woken', { name: environ.name, key: environ.key });
        }

        await this.kubernetes.pod.waitForReady(getEnvironPodName(environ));
        await this.annotate(environ, { [Environ.ANNOTATIONS.lastActiveAt]: new Date().toISOString() });
    }



    // Until the request materializing it has finished: ready, or failed with its reason.
    private async waitForEnviron(environ: Environ): Promise<Environ> {

        const deadline = Date.now() + Environ.WAIT_TIMEOUT_MS;

        while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, Environ.WAIT_POLL_MS));

            const statefulSet = (await this.kubernetes.statefulSet.get(environ.name))!;

            if (getState(statefulSet) === 'ready') {
                await this.wakeEnviron(environ);

                return environ;
            }

            if (getState(statefulSet) === 'failed')
                throw new InternalServerErrorException(`Materializing the environ failed: ${getAnnotation(statefulSet, Environ.ANNOTATIONS.failure)}`);
        }

        throw new InternalServerErrorException('Materializing the environ took too long');
    }



    // Each written through exec, its folders made first: Kubernetes has no copy, and exec passes stdin through whole.
    private async writeSpecFiles(podName: Kubernetes.Pod.Name, spec: Spec.Base): Promise<void> {
        for (const [path, contents] of Object.entries(spec.files)) {
            const result = await this.kubernetes.pod.exec(podName, CONTAINER, {
                command:        ['sh', '-c', 'mkdir -p "$(dirname "$1")" && cat > "$1"', 'sh', path],
                stdin:          contents,
                env:            {},
                timeoutSeconds: Kubernetes.Exec.DEFAULT_TIMEOUT_SECONDS,
            });

            if (result.exitCode !== 0)
                throw new Error(`Writing ${path} exited ${result.exitCode}: ${result.stderr.trim().slice(-2000)}`);
        }
    }



    private async runSetup(podName: Kubernetes.Pod.Name, spec: Spec.Base): Promise<void> {
        for (const command of spec.setup) {
            const result = await this.kubernetes.pod.exec(podName, CONTAINER, {
                command,
                stdin:          null,
                env:            {},
                timeoutSeconds: Spec.SETUP_TIMEOUT_SECONDS,
            });

            if (result.exitCode !== 0)
                throw new Error(`${command.join(' ')} exited ${result.exitCode}: ${result.stderr.trim().slice(-2000)}`);
        }
    }



    private async setState(environ: Environ, state: Environ.State, failure = ''): Promise<void> {
        await this.annotate(environ, {
            [Environ.ANNOTATIONS.state]:   state,
            [Environ.ANNOTATIONS.failure]: failure.slice(-2000),
        });
    }



    private async annotate(environ: Environ, annotations: Record<string, string>): Promise<void> {
        await this.kubernetes.statefulSet.patch(environ.name, { metadata: { annotations } });
    }



    // Its spec's ports, behind a NodePort Service: none if it has none.
    private async exposeEnviron(environ: Environ, spec: Spec.Environ): Promise<void> {

        if (spec.ports.length === 0)
            return;

        await this.kubernetes.service.create(getNodePortService(environ, spec));
    }



    // Each made by the first pod to mount it: an existing one is kept as it is.
    private async ensureSharedVolumes(spec: Spec.Base): Promise<void> {
        for (const claim of getSharedVolumeClaims(spec))
            await this.kubernetes.persistentVolumeClaim.create(claim);
    }



    // Running, and quiet for longer than its idle minutes: scaled to zero, its volume kept. One failing is logged and
    // tried again on the next sweep; Kubernetes being off is skipped quietly.
    private async sleepIdleEnvirons(): Promise<void> {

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
                await this.kubernetes.statefulSet.scale(name, 0);

                this.log.info('Environ asleep (idle)', { name, key: getAnnotation(statefulSet, Environ.ANNOTATIONS.key) });
            }
            catch (error) {
                this.log.warning('Putting an idle environ to sleep failed', { name, error: getMessage(error) });
            }
        }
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
