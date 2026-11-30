import { Module } from '@nestjs/common';
import { NodeHttpController } from '../node/controllers/node-http.controller';
import { NodeRepository } from '../node/node.repository';
import { NodeService } from '../node/node.service';
import { EnvironRepository } from './environ.repository';
import { OSEnvironmentService } from './os-environment.service';

/**
 * OS Environment (docs/design/os-environs.md): the nodes, and the containers (environs) they run for other services.
 * Other applications use OSEnvironmentService only.
 */
@Module({
    controllers: [NodeHttpController],
    providers:   [OSEnvironmentService, EnvironRepository, NodeService, NodeRepository],
    exports:     [OSEnvironmentService],
})
export class OSEnvironmentModule {}
