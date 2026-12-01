import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import axios, { type AxiosInstance } from 'axios';
import { OSEnvironment } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { NodeRepository } from './node.repository';

import Environ = OSEnvironment.Environ;

/** Nodes act through the server as the system: they carry no user. */
const NODE = Principal.SELF('os-environment.node');

/** The service's own work: placing environs, and calling the nodes they live on. */
const SYSTEM = Principal.SELF('os-environment');

/** Creating an environ runs its setup (an environment's install): minutes, the first time. */
const REQUEST_TIMEOUT_MS = 11 * 60_000;



// The machines that run environs: each registers by name when its process starts, then heartbeats. Ready or Lost is
// read from its last beat, never stored. An environ's calls go to the node it lives on (OSEnvironment.NodeAPI), at the
// URL it registered, with the server's internal token.
@Injectable()
export class NodeService {

    private readonly clients: Record<OSEnvironment.Node.Rid, AxiosInstance> = {};

    constructor(
        private readonly repository: NodeRepository,
    ) {}



    public async register(request: OSEnvironment.API.AudienceNode.Register.Request): Promise<OSEnvironment.API.AudienceNode.Register.Response> {
        const node = await this.repository.register(NODE, request);

        return { node };
    }



    // Where a new environ goes: a Ready node, the most recently seen. With several, its budget will decide.
    public async getForPlacement(): Promise<OSEnvironment.Node> {

        const nodes = await this.repository.list(SYSTEM);
        const ready = nodes.find(node => OSEnvironment.Node.isReady(node));

        if (!ready)
            throw new ServiceUnavailableException('No OS Environment node is running');

        return ready;
    }



    // A node the service doesn't know (its row deleted) gets a 404, and registers again.
    public async heartbeat(rid: OSEnvironment.Node.Rid): Promise<OSEnvironment.API.AudienceNode.Heartbeat.Response> {
        const node = await this.repository.heartbeat(NODE, rid);

        if (!node)
            throw new NotFoundException('Unknown node: register again');

        return { node };
    }



    public async createStable(environ: Environ.Stable, spec: Environ.Stable.Spec): Promise<void> {
        await OSEnvironment.NodeAPI.createStable(await this.getClient(environ), environ.rid, { spec });
    }



    public async createEphemeral(environ: Environ.Ephemeral, spec: Environ.Ephemeral.Spec): Promise<void> {
        await OSEnvironment.NodeAPI.createEphemeral(await this.getClient(environ), environ.rid, { spec });
    }



    public async updateCompute(environ: Environ.Stable, compute: Environ.Compute): Promise<void> {
        await OSEnvironment.NodeAPI.updateCompute(await this.getClient(environ), environ.rid, { compute });
    }



    public async start(environ: Environ.Stable): Promise<void> {
        await OSEnvironment.NodeAPI.start(await this.getClient(environ), environ.rid);
    }



    public async stop(environ: Environ.Stable): Promise<void> {
        await OSEnvironment.NodeAPI.stop(await this.getClient(environ), environ.rid);
    }



    public async remove(environ: Environ): Promise<void> {
        await OSEnvironment.NodeAPI.remove(await this.getClient(environ), environ.rid);
    }



    public async exec(environ: Environ, request: Environ.Exec.Request): Promise<Environ.Exec.Result> {
        return OSEnvironment.NodeAPI.exec(await this.getClient(environ), environ.rid, request);
    }



    // The environ's node's client: one per node, made again if it registered a new URL.
    private async getClient(environ: Environ): Promise<AxiosInstance> {

        const node     = await this.repository.get(SYSTEM, environ.nodeRid);
        const existing = this.clients[node.rid];

        if (existing?.defaults.baseURL === node.url)
            return existing;

        return this.clients[node.rid] = axios.create({
            baseURL: node.url,
            headers: { authorization: `Bearer ${requireEnv('QUARRY_INTERNAL_TOKEN')}` },
            timeout: REQUEST_TIMEOUT_MS,
        });
    }
}
