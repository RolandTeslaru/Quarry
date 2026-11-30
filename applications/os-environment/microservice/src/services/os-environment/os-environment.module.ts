import { Module } from '@nestjs/common';
import { NodeHttpController } from '../node/controllers/node-http.controller';
import { NodeRepository } from '../node/node.repository';
import { NodeService } from '../node/node.service';

/**
 * OS Environment (docs/design/os-environs.md): the nodes, and the containers (environs) they run for other services.
 * So far nodes only: registering and heartbeating.
 */
@Module({
    controllers: [NodeHttpController],
    providers:   [NodeService, NodeRepository],
})
export class OSEnvironmentModule {}
