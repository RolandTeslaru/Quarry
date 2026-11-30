import { ForbiddenException, Injectable, InternalServerErrorException, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { z } from 'zod';
import { OSEnvironment } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { NodeService } from '../node/node.service';
import { EnvironRepository } from './environ.repository';

import Environ = OSEnvironment.Environ;
import Stable  = OSEnvironment.Environ.Stable;

type Spec = z.output<typeof Stable.Spec>;

// The service's own work: placing, materializing, starting and stopping environs.
const SYSTEM = Principal.SELF('os-environment');

const IDLE_SWEEP_INTERVAL_MS = 60_000;

// Waiting for another request's environ to be materialized: its setup may take minutes the first time.
const WAIT_POLL_MS    = 1_000;
const WAIT_TIMEOUT_MS = 11 * 60_000;



// OS Environment, as other applications use it: environs. Only services keep them, never users: the owner is the
// calling service (`Principal.SELF('data-connection')`). A stable environ is found by its owner's key, placed on a
// Ready node and materialized there the first time, started again when stopped, and stopped after its idle minutes
// without an exec. Its nodes are NodeService's.
//
//   ensureStableEnviron   the owner's environ with that key, running when it returns: ready for an exec
//   execInEnviron         one process in one of the owner's environs: stdin in, exit and output back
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
    public async ensureStableEnviron(principal: Principal, key: Stable.Key, input: Stable.Spec): Promise<Stable> {

        const owner = getOwner(principal);
        const spec  = Stable.Spec.parse(input);

        const environ = await this.repository.getByKey(SYSTEM, owner, key);

        if (!environ)
            return this.placeEnviron(owner, key, spec);

        switch (environ.state) {
            case 'running':  return environ;
            case 'stopped':  return this.startEnviron(environ);
            case 'creating': return this.waitForEnviron(environ);
            case 'failed':   return this.rematerializeEnviron(environ, spec);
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



    // On a Ready node. Another request that inserted the key first is materializing it: wait for that one.
    private async placeEnviron(owner: Environ.Owner, key: Stable.Key, spec: Spec): Promise<Stable> {

        const node    = await this.nodes.getForPlacement();
        const environ = await this.repository.insert(SYSTEM, {
            owner,
            key,
            image:       spec.image,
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
    private async materializeEnviron(environ: Stable, spec: Spec): Promise<Stable> {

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



    private async rematerializeEnviron(environ: Stable, spec: Spec): Promise<Stable> {

        const creating = await this.repository.setState(SYSTEM, environ.rid, 'creating');

        return this.materializeEnviron(creating, spec);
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
