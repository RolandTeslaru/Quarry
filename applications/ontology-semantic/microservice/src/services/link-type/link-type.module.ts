import { Module } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { LinkTypeRepository } from './link-type.repository';
import { LinkTypeService } from './link-type.service';
import { LinkTypeController } from './controllers/http.controller';
import { LinkTypeTools } from './controllers/link-type.tools';
import { DatasetModule } from '@quarry/datasets-microservice';

@Module({
    imports:     [
        LibraryModule,
        GatekeeperModule,
        DatasetModule,
        ObjectTypeModule,
        DurableModule.registerEvent(Ontology.DurableEvent.LinkTypeChanged),
    ],
    controllers: [LinkTypeController],
    providers:   [LinkTypeService, LinkTypeRepository, LinkTypeTools],
    exports:     [LinkTypeService],
})
export class LinkTypeModule {}
