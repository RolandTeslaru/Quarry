import { createHash } from 'node:crypto';
import { Injectable, InternalServerErrorException, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type * as k8s from '@kubernetes/client-node';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Kubernetes, Kubes } from '@quarry/shared/domain';
import {
    CONTAINER,
    ENVIRON_LABELS,
    LABELS,
    getEnvironPodName,
    getNodePortService,
    getOwner,
    getStatefulSet,
    getWorkVolumeClaimName,
} from '../../manifests';
import { ensureSharedVolumes, runSetup, writeSpecFiles } from '../../materialize';
import { KubernetesService } from '../kubernetes/kubernetes.service';
import { getMessage } from '../kubernetes/utils';

import Environ     = Kubes.Environ;
import Exec        = Kubernetes.Exec;
import Spec        = Kubes.Spec;
import StatefulSet = Kubernetes.StatefulSet;

/** What a patch to an environ's StatefulSet changes: Kubes' annotations by their short names, and its replicas. */
type StatefulSetChanges = Partial<Record<keyof typeof Environ.ANNOTATIONS, string>> & {
    readonly replicas?:        number;
    readonly resourceVersion?: string;      // only if nobody changed it since
};



/** Environs: StatefulSets kept by their owner's key, materialized once, asleep when idle. */
@Injectable()
export class EnvironService implements OnModuleInit, OnModuleDestroy {

    private readonly log = System.log.withContext('Kubes.Environ');

    private idleSweep: ReturnType<typeof setInterval> | undefined;

    constructor(
        private readonly kubernetes: KubernetesService,
    ) {}



    public onModuleInit(): void {
        this.idleSweep = setInterval(() => void this.sleepIdle(), Environ.IDLE_SWEEP_INTERVAL_MS);
    }



    public onModuleDestroy(): void {
        clearInterval(this.idleSweep);
    }



    // Whoever creates it materializes it; anyone arriving while it's being materialized waits for them.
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



    // Woken first if it sleeps. A non-zero exit is a result; only exec itself failing throws.
    public async exec(principal: Principal.Service, environ: Environ, request: Exec.Request): Promise<Exec.Result> {

        await this.wake(environ);

        return this.kubernetes.pod.exec(getEnvironPodName(environ), CONTAINER, Exec.Request.parse(request));
    }



    // A port its spec exposes. The same while it sleeps and wakes.
    public async getAddress(principal: Principal.Service, environ: Environ, port: number): Promise<Environ.Address> {

        const serviceName = Kubernetes.Service.Name.parse(environ.name);

        const address = await this.kubernetes.service.getNodeAddress(serviceName, port);

        if (!address)
            throw new NotFoundException(`Port ${port} isn't exposed`);

        return address;
    }



    // The same owner and key always name the same environ: whether it exists is `ensure`'s to find out.
    public get(principal: Principal.Service, key: Environ.Key): Environ {
        return getEnvironHandle(getOwner(principal), key);
    }



    public async touch(principal: Principal.Service, environ: Environ): Promise<void> {
        await this.patchStatefulSet(environ.name, { lastActiveAt: new Date().toISOString() });
    }



    // A new pod from its template (a rebuilt image, a wedged process), on the same volume: ready when it returns.
    public async restart(principal: Principal.Service, environ: Environ): Promise<void> {

        await this.patchStatefulSet(environ.name, { replicas: 0 });
        await this.kubernetes.pod.waitForGone(getEnvironPodName(environ));
        await this.wake(environ);

        this.log.info('Environ restarted', { name: environ.name, key: environ.key });
    }



    // Running, and quiet for longer than its idle minutes: scaled to zero, its volume kept. One failing is logged and
    // tried again on the next sweep; Kubernetes being off is skipped quietly.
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

            const name = StatefulSet.Name.parse(statefulSet.metadata!.name);

            try {
                await this.patchStatefulSet(name, { replicas: 0 });

                const key = getAnnotation(statefulSet, Environ.ANNOTATIONS.key);

                this.log.info('Environ asleep (idle)', { name, key });
            }
            catch (error) {
                this.log.warning('Putting an idle environ to sleep failed', { name, error: getMessage(error) });
            }
        }
    }



    // Every one of the owner's whose key starts with `keyPrefix`: its StatefulSet, its work volume with it, and its
    // Service. Its owner's work is gone (a workspace purged): what was on its volume goes too. None left is fine.
    public async deleteMany(principal: Principal.Service, keyPrefix: string): Promise<void> {

        const owner        = getOwner(principal);
        const statefulSets = await this.kubernetes.statefulSet.list({ ...ENVIRON_LABELS, [LABELS.owner]: owner });

        for (const statefulSet of statefulSets) {
            const key = getAnnotation(statefulSet, Environ.ANNOTATIONS.key);

            if (!key?.startsWith(keyPrefix))
                continue;

            const name = StatefulSet.Name.parse(statefulSet.metadata!.name);

            await this.kubernetes.statefulSet.delete(name);
            await this.kubernetes.service.delete(Kubernetes.Service.Name.parse(name));

            this.log.info('Environ deleted', { name, key });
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



    // Its pod: its files written to its volume, its setup run there. `ready` once done; `failed`, with the reason, if
    // not.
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
    private async reconcile(
        environ:     Environ,
        statefulSet: k8s.V1StatefulSet,
        spec:        Spec.Environ,
        specHash:    string,
    ): Promise<Environ> {

        if (getAnnotation(statefulSet, Environ.ANNOTATIONS.specHash) !== specHash)
            return this.rematerialize(environ, statefulSet, spec, specHash);

        if (getAnnotation(statefulSet, Environ.ANNOTATIONS.idleMinutes) !== String(spec.idleMinutes))
            await this.patchStatefulSet(environ.name, { idleMinutes: String(spec.idleMinutes) });

        await this.wake(environ);

        return environ;
    }



    // Claimed first: if another request claimed it, that one is materializing it, so wait. Then cleared, and made again
    // from an empty volume with the new spec: its StatefulSet applied as it now should be (one replica, the new
    // template), its ports exposed again.
    private async rematerialize(
        environ:     Environ,
        statefulSet: k8s.V1StatefulSet,
        spec:        Spec.Environ,
        specHash:    string,
    ): Promise<Environ> {

        const { resourceVersion } = statefulSet.metadata!;

        const claimed = await this.patchStatefulSet(environ.name, { state: 'creating', resourceVersion });

        if (!claimed)
            return this.waitFor(environ);

        await this.clear(environ);
        await ensureSharedVolumes(this.kubernetes, spec);

        await this.kubernetes.statefulSet.apply(getStatefulSet(environ, spec, specHash));

        const serviceName = Kubernetes.Service.Name.parse(environ.name);

        await this.kubernetes.service.delete(serviceName);
        await this.expose(environ, spec);

        return this.materialize(environ, spec);
    }



    // Its pod stopped and its volume deleted: its next pod starts from an empty directory. Its StatefulSet is kept.
    private async clear(environ: Environ): Promise<void> {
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

            if (getState(statefulSet) === 'failed') {
                const failure = getAnnotation(statefulSet, Environ.ANNOTATIONS.failure);

                throw new InternalServerErrorException(`Materializing the environ failed: ${failure}`);
            }
        }

        throw new InternalServerErrorException('Materializing the environ took too long');
    }



    // A merge patch: false if a `resourceVersion` was given and somebody changed it since.
    private async patchStatefulSet(name: StatefulSet.Name, changes: StatefulSetChanges): Promise<boolean> {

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



// The same owner and key always name the same StatefulSet: finding it needs no record of its own.
function getEnvironHandle(owner: Kubes.Owner, key: Environ.Key): Environ {

    const digest = createHash('sha256').update(`${owner}\0${key}`).digest('hex');

    return {
        name: StatefulSet.Name.parse(`kubes-environ-${digest.slice(0, 24)}`),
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
