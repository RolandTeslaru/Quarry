import { Injectable, NotFoundException } from '@nestjs/common';
import { OSEnvironment } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { NodeRepository } from './node.repository';

/** Nodes act through the server as the system: they carry no user. */
const NODE = Principal.SELF('os-environment.node');



// The machines that run environs: each registers by name when its process starts, then heartbeats. Ready or Lost is
// read from its last beat, never stored.
@Injectable()
export class NodeService {

    constructor(
        private readonly repository: NodeRepository,
    ) {}



    public async register(request: OSEnvironment.API.AudienceNode.Register.Request): Promise<OSEnvironment.API.AudienceNode.Register.Response> {
        const node = await this.repository.register(NODE, request);

        return { node };
    }



    // A node the service doesn't know (its row deleted) gets a 404, and registers again.
    public async heartbeat(rid: OSEnvironment.Node.Rid): Promise<OSEnvironment.API.AudienceNode.Heartbeat.Response> {
        const node = await this.repository.heartbeat(NODE, rid);

        if (!node)
            throw new NotFoundException('Unknown node: register again');

        return { node };
    }
}
