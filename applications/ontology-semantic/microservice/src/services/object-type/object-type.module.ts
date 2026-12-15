import { Module, forwardRef } from '@nestjs/common';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectTypeRepository } from './object-type.repository';
import { ObjectTypeService } from './object-type.service';
import { ObjectTypeController } from './controllers/http.controller';
import { ObjectTypeTools } from './controllers/object-type.tools';
import { DatasetModule } from '@quarry/datasets-microservice';
import { HolocronModule } from '@quarry/holocron-microservice';

/** Object types, checked against their backing datasets' schemas (Catalog's), each with Holocron's pipeline: they need each other (forwardRef). */
@Module({
    imports:     [LibraryModule, GatekeeperModule, DatasetModule, forwardRef(() => HolocronModule)],
    controllers: [ObjectTypeController],
    providers:   [ObjectTypeService, ObjectTypeRepository, ObjectTypeTools],
    exports:     [ObjectTypeService],
})
export class ObjectTypeModule {}
