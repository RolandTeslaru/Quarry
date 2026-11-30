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

/** The service's own work: creating, starting and stopping environs. */
const SYSTEM = Principal.SELF('os-environment');

/** How often running environs are checked for idleness. */
const IDLE_SWEEP_INTERVAL_MS = 60_000;

/** While another request creates the environ: how often to look, and for how long. */
const CREATING_POLL_MS    = 1_000;
const CREATING_TIMEOUT_MS = 11 * 60_000;



// OS Environment, as other applications use it: environs. Only services keep them, never users: the owner is the
// calling service (`Principal.SELF('data-connection')`). A stable environ is found by its owner's key, created on a
// Ready node the first time, started again when stopped, and stopped after its idle minutes without an exec. Its
// nodes are NodeService's.
//
//   ensureStable   the owner's environ with that key, running when it returns: ready for an exec
//   exec           one process in one of the owner's environs: stdin in, exit and output back
@Injectable()
export class OSEnvironmentService implements OnModuleInit, OnModuleDestroy {

    private readonly log = System.log.withContext('Environs');

    private idleSweep: ReturnType<typeof setInterval> | undefined;

    constructor(
        private readonly repository: EnvironRepository,
        private readonly nodes:      NodeService,
    ) {}



    public onModuleInit(): void {
        this.idleSweep = setInterval(() => void this.stopIdle(), IDLE_SWEEP_INTERVAL_MS);
    }



    public onModuleDestroy(): void {
        clearInterval(this.idleSweep);
    }



    public async ensureStable(principal: Principal, key: Stable.Key, spec: Stable.Spec): Promise<Stable> {
        return this.ensure(getOwner(principal), key, Stable.Spec.parse(spec));
    }



    // Only its owner's. A stopped one is started first.
    public async exec(principal: Principal, rid: Environ.Rid, request: Environ.Exec.Request): Promise<Environ.Exec.Result> {

        const found = await this.repository.get(SYSTEM, rid);

        if (!found || found.owner !== getOwner(principal))
            throw new NotFoundException('Not found');

        const environ = found.state === 'stopped' ? await this.start(found) : found;

        await this.repository.touch(SYSTEM, environ.rid);

        return this.nodes.exec(environ, request);
    }



    // Running when it returns, whatever it took to get there.
    private async ensure(owner: Environ.Owner, key: Stable.Key, spec: z.output<typeof Stable.Spec>): Promise<Stable> {

        const environ = await this.repository.getByKey(SYSTEM, owner, key);

        if (!environ)
            return this.create(owner, key, spec);

        switch (environ.state) {
            case 'running':  return environ;
            case 'stopped':  return this.start(environ);
            case 'creating': return this.waitWhileCreating(environ);
            case 'failed':   return this.createOnNode(await this.repository.setState(SYSTEM, environ.rid, 'creating'), spec);
        }
    }



    // Placed on a Ready node. A request that lost the race for the key waits for the one that won.
    private async create(owner: Environ.Owner, key: Stable.Key, spec: z.output<typeof Stable.Spec>): Promise<Stable> {

        const node    = await this.nodes.getForPlacement();
        const environ = await this.repository.insert(SYSTEM, {
            owner,
            key,
            image:       spec.image,
            compute:     spec.compute,
            idleMinutes: spec.idleMinutes,
            nodeRid:     node.rid,
        });

        if (!environ)
            return this.ensure(owner, key, spec);

        return this.createOnNode(environ, spec);
    }



    // `running` once its node has created it; `failed`, with the node's reason, if it couldn't.
    private async createOnNode(environ: Stable, spec: z.output<typeof Stable.Spec>): Promise<Stable> {

        try {
            await this.nodes.createStable(environ, spec);
        }
        catch (error) {
            const message = getNodeMessage(error);

            await this.repository.setState(SYSTEM, environ.rid, 'failed', { message });

            throw new InternalServerErrorException(`Creating the environ failed: ${message}`);
        }

        this.log.info('Environ created', {
            rid:   environ.rid,
            owner: environ.owner,
            key:   environ.key,
            node:  environ.nodeRid,
        });

        return this.repository.setState(SYSTEM, environ.rid, 'running');
    }



    private async start(environ: Stable): Promise<Stable> {

        await this.nodes.start(environ);

        return this.repository.setState(SYSTEM, environ.rid, 'running');
    }



    private async waitWhileCreating(environ: Stable): Promise<Stable> {

        const deadline = Date.now() + CREATING_TIMEOUT_MS;

        while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, CREATING_POLL_MS));

            const current = await this.repository.get(SYSTEM, environ.rid);

            if (current?.state === 'running')
                return current;

            if (current?.state === 'failed')
                throw new InternalServerErrorException(`Creating the environ failed: ${current.failure?.message}`);
        }

        throw new InternalServerErrorException('Creating the environ took too long');
    }



    // One failing to stop is logged and tried again on the next sweep.
    private async stopIdle(): Promise<void> {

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
