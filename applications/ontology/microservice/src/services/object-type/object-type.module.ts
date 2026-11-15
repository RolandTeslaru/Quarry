import { Module } from '@nestjs/common';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectTypeRepository } from './object-type.repository';
import { ObjectTypeService } from './object-type.service';
import { ObjectTypeController } from './controllers/http.controller';
import { CatalogModule } from '@quarry/catalog-microservice';

/** Object types, checked against their backing datasets' schemas (Catalog's). */
@Module({
    imports:     [LibraryModule, GatekeeperModule, CatalogModule],
    controllers: [ObjectTypeController],
    providers:   [ObjectTypeService, ObjectTypeRepository],
    exports:     [ObjectTypeService],
})
export class ObjectTypeModule {}
