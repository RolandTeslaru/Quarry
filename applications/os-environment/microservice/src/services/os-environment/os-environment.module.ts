import { Module } from '@nestjs/common';
import { EnvironRepository } from '../environ/environ.repository';
import { EnvironService } from '../environ/environ.service';
import { NodeHttpController } from '../node/controllers/node-http.controller';
import { NodeRepository } from '../node/node.repository';
import { NodeService } from '../node/node.service';
import { OSEnvironmentService } from './os-environment.service';

/**
 * OS Environment (docs/design/os-environs.md): the nodes, and the containers (environs) they run for other services.
 * Other applications use OSEnvironmentService only.
 */
@Module({
    controllers: [NodeHttpController],
    providers:   [OSEnvironmentService, EnvironService, EnvironRepository, NodeService, NodeRepository],
    exports:     [OSEnvironmentService],
})
export class OSEnvironmentModule {}
