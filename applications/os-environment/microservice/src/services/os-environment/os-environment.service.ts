import { ForbiddenException, Injectable, InternalServerErrorException, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { OSEnvironment } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { NodeService } from '../node/node.service';
import { EnvironRepository } from './environ.repository';

import Environ   = OSEnvironment.Environ;
import Stable    = OSEnvironment.Environ.Stable;
import Ephemeral = OSEnvironment.Environ.Ephemeral;

// The service's own work: placing, materializing, starting and stopping environs.
const SYSTEM = Principal.SELF('os-environment');

const IDLE_SWEEP_INTERVAL_MS = 60_000;

// Waiting for another request's environ to be materialized: its setup may take minutes the first time.
const WAIT_POLL_MS    = 1_000;
const WAIT_TIMEOUT_MS = 11 * 60_000;



// OS Environment, as other applications use it: environs. Only services keep them, never users: the owner is the
// calling service (`Principal.SELF('data-connection')`). A stable environ is found by its owner's key, placed on a
// Ready node and materialized there the first time, started again when stopped, and stopped after its idle minutes
// without an exec. It follows its owner's spec: materialized again when what it's built from changes (image, files,
// env, volumes, setup), its limits updated in place when only they do. An ephemeral environ is placed and materialized
// for one piece of work and never stored: its owner holds the handle, and removes it when done; Docker removes it once
// its lifetime has passed, if its owner never does. Its nodes are NodeService's.
//
//   ensureStableEnviron      the owner's environ with that key, running when it returns: ready for an exec
//   execInEnviron            one process in one of the owner's stable environs: stdin in, exit and output back
//   createEphemeralEnviron   a new one, materialized when it returns: ready for an exec
//   execInEphemeralEnviron   one process in it, as execInEnviron
//   removeEphemeralEnviron   gone, with whatever still runs in it
@Injectable()
export class OSEnvironmentService implements OnModuleInit, OnModuleDestroy {

    private readonly log = System.log.withContext('Environs');

    private idleSweep: ReturnType<typeof setInterval> | undefined;

    constructor(
        private readonly repository: EnvironRepository,
        private readonly nodes:      NodeService,
    ) {}



    public onModuleInit(): void {
        this.idleSweep = setInterval(() => void this.stopIdleEnvirons(), IDLE_SWEEP_INTERVAL_MS);
    }



    public onModuleDestroy(): void {
        clearInterval(this.idleSweep);
    }



    // Whoever places the environ materializes it; anyone arriving while it's being materialized waits for them.
    public async ensureStableEnviron(principal: Principal, key: Stable.Key, spec: Stable.Spec): Promise<Stable> {

        const owner    = getOwner(principal);
        const specHash = await Stable.Spec.getHash(spec);

        const environ = await this.repository.getByKey(SYSTEM, owner, key);

        if (!environ)
            return this.placeEnviron(owner, key, spec, specHash);

        switch (environ.state) {
            case 'creating': return this.waitForEnviron(environ);
            case 'failed':   return this.rematerializeEnviron(environ, spec, specHash);
            case 'running':
            case 'stopped':  return this.reconcileEnviron(environ, spec, specHash);
        }
    }



    // Only its owner's. A stopped one is started first.
    public async execInEnviron(
        principal: Principal,
        rid:       Environ.Rid,
        request:   Environ.Exec.Request,
    ): Promise<Environ.Exec.Result> {

        const found = await this.repository.get(SYSTEM, rid);

        if (!found || found.owner !== getOwner(principal))
            throw new NotFoundException('Not found');

        const environ = found.state === 'stopped' ? await this.startEnviron(found) : found;

        await this.repository.touch(SYSTEM, environ.rid);

        return this.nodes.exec(environ, request);
    }



    public async createEphemeralEnviron(principal: Principal, spec: Ephemeral.Spec): Promise<Ephemeral> {

        const node = await this.nodes.getForPlacement();

        const environ: Ephemeral = {
            kind:            'ephemeral',
            rid:             Environ.createRid(),
            owner:           getOwner(principal),
            image:           spec.image,
            compute:         spec.compute,
            nodeRid:         node.rid,
            lifetimeMinutes: spec.lifetimeMinutes,
            createdAt:       new Date(),
        };

        try {
            await this.nodes.createEphemeral(environ, spec);
        }
        catch (error) {
            throw new InternalServerErrorException(`Materializing the environ failed: ${getNodeMessage(error)}`);
        }

        return environ;
    }



    // The node's reason when it couldn't run it (timed out, gone): a non-zero exit is a result, not an error.
    public async execInEphemeralEnviron(principal: Principal, environ: Ephemeral, request: Environ.Exec.Request): Promise<Environ.Exec.Result> {

        requireOwner(principal, environ);

        try {
            return await this.nodes.exec(environ, request);
        }
        catch (error) {
            throw new InternalServerErrorException(getNodeMessage(error));
        }
    }



    public async removeEphemeralEnviron(principal: Principal, environ: Ephemeral): Promise<void> {

        requireOwner(principal, environ);

        await this.nodes.remove(environ);
    }



    // On a Ready node. Another request that inserted the key first is materializing it: wait for that one.
    private async placeEnviron(owner: Environ.Owner, key: Stable.Key, spec: Stable.Spec, specHash: string): Promise<Stable> {

        const node    = await this.nodes.getForPlacement();
        const environ = await this.repository.insert(SYSTEM, {
            owner,
            key,
            image:       spec.image,
            specHash,
            compute:     spec.compute,
            idleMinutes: spec.idleMinutes,
            nodeRid:     node.rid,
        });

        if (!environ) {
            const placed = await this.repository.getByKey(SYSTEM, owner, key);

            return this.waitForEnviron(placed!);
        }

        return this.materializeEnviron(environ, spec);
    }



    // On its node: its container, files and setup. `running` once there; `failed`, with the node's reason, if not.
    private async materializeEnviron(environ: Stable, spec: Stable.Spec): Promise<Stable> {

        try {
            await this.nodes.createStable(environ, spec);
        }
        catch (error) {
            const message = getNodeMessage(error);

            await this.repository.setState(SYSTEM, environ.rid, 'failed', { message });

            throw new InternalServerErrorException(`Materializing the environ failed: ${message}`);
        }

        this.log.info('Environ materialized', {
            rid:   environ.rid,
            owner: environ.owner,
            key:   environ.key,
            node:  environ.nodeRid,
        });

        return this.repository.setState(SYSTEM, environ.rid, 'running');
    }



    // A running or stopped one, brought to its spec: materialized again if what it's built from changed, its limits
    // updated in place if only they did, then started if it was stopped.
    private async reconcileEnviron(environ: Stable, spec: Stable.Spec, specHash: string): Promise<Stable> {

        if (environ.specHash !== specHash)
            return this.rematerializeEnviron(environ, spec, specHash);

        const current = hasLimits(environ, spec) ? environ : await this.setEnvironLimits(environ, spec);

        if (current.state === 'stopped')
            return this.startEnviron(current);

        return current;
    }



    // From scratch on its node, with the new spec. Another request that started first is materializing it: wait.
    private async rematerializeEnviron(environ: Stable, spec: Stable.Spec, specHash: string): Promise<Stable> {

        const creating = await this.repository.startRematerializing(SYSTEM, environ.rid, {
            image:       spec.image,
            specHash,
            compute:     spec.compute,
            idleMinutes: spec.idleMinutes,
        });

        if (!creating)
            return this.waitForEnviron(environ);

        return this.materializeEnviron(creating, spec);
    }



    // In place, on its container whether running or stopped: nothing rebuilt.
    private async setEnvironLimits(environ: Stable, spec: Stable.Spec): Promise<Stable> {

        await this.nodes.updateCompute(environ, spec.compute);

        return this.repository.setLimits(SYSTEM, environ.rid, {
            compute:     spec.compute,
            idleMinutes: spec.idleMinutes,
        });
    }



    private async startEnviron(environ: Stable): Promise<Stable> {

        await this.nodes.start(environ);

        return this.repository.setState(SYSTEM, environ.rid, 'running');
    }



    // Until the request materializing it has finished: running, or failed with its reason.
    private async waitForEnviron(environ: Stable): Promise<Stable> {

        const deadline = Date.now() + WAIT_TIMEOUT_MS;

        while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, WAIT_POLL_MS));

            const current = (await this.repository.get(SYSTEM, environ.rid))!;

            if (current.state === 'running')
                return current;

            if (current.state === 'failed')
                throw new InternalServerErrorException(`Materializing the environ failed: ${current.failure!.message}`);
        }

        throw new InternalServerErrorException('Materializing the environ took too long');
    }



    // One failing to stop is logged and tried again on the next sweep.
    private async stopIdleEnvirons(): Promise<void> {

        const idle = await this.repository.listIdle(SYSTEM);

        for (const environ of idle) {
            try {
                await this.nodes.stop(environ);
                await this.repository.setState(SYSTEM, environ.rid, 'stopped');

                this.log.info('Environ stopped (idle)', { rid: environ.rid, key: environ.key });
            }
            catch (error) {
                this.log.warning('Stopping an idle environ failed', { rid: environ.rid, error: getNodeMessage(error) });
            }
        }
    }
}



// The node's own message (Nest's `message` in its error body), else the request's.
function getNodeMessage(error: unknown): string {

    if (isAxiosError(error))
        return error.response?.data?.message ?? error.message;

    return error instanceof Error ? error.message : String(error);
}



function getOwner(principal: Principal): Environ.Owner {

    if (principal.type !== 'service')
        throw new ForbiddenException('Only services keep environs');

    return Environ.Owner.parse(principal.reason);
}



function requireOwner(principal: Principal, environ: Ephemeral): void {

    if (environ.owner !== getOwner(principal))
        throw new NotFoundException('Not found');
}



function hasLimits(environ: Stable, spec: Stable.Spec): boolean {
    return environ.compute.cpuCores === spec.compute.cpuCores
        && environ.compute.memoryGb === spec.compute.memoryGb
        && environ.idleMinutes      === spec.idleMinutes;
}
