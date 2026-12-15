import { Module, forwardRef } from '@nestjs/common';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { HolocronModule } from '@quarry/holocron-microservice';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { LinkTypeRepository } from './link-type.repository';
import { LinkTypeService } from './link-type.service';
import { LinkTypeController } from './controllers/http.controller';
import { LinkTypeTools } from './controllers/link-type.tools';
import { DatasetModule } from '@quarry/datasets-microservice';

/** Link types, checked against the object types they name and their join datasets' schemas (Catalog's). */
@Module({
    imports:     [
        LibraryModule,
        GatekeeperModule,
        DatasetModule,
        forwardRef(() => ObjectTypeModule),
        forwardRef(() => HolocronModule),
    ],
    controllers: [LinkTypeController],
    providers:   [LinkTypeService, LinkTypeRepository, LinkTypeTools],
    exports:     [LinkTypeService],
})
export class LinkTypeModule {}
