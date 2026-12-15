import { Module } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectTypeRepository } from './object-type.repository';
import { ObjectTypeService } from './object-type.service';
import { ObjectTypeController } from './controllers/http.controller';
import { ObjectTypeTools } from './controllers/object-type.tools';
import { DatasetModule } from '@quarry/datasets-microservice';

@Module({
    imports:     [
        LibraryModule,
        GatekeeperModule,
        DatasetModule,
        DurableModule.registerEvent(
            Ontology.DurableEvent.ObjectTypeCreated,
            Ontology.DurableEvent.ObjectTypeReplaced,
            Ontology.DurableEvent.ObjectTypeInitializationRetried,
        ),
    ],
    controllers: [ObjectTypeController],
    providers:   [ObjectTypeService, ObjectTypeRepository, ObjectTypeTools],
    exports:     [ObjectTypeService],
})
export class ObjectTypeModule {}
