import { Module, forwardRef } from '@nestjs/common';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { HolocronModule } from '../holocron/holocron.module';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { LinkTypeRepository } from './link-type.repository';
import { LinkTypeService } from './link-type.service';
import { LinkTypeController } from './controllers/http.controller';
import { LinkTypeTools } from './controllers/link-type.tools';
import { DatasetModule } from '@quarry/datasets-microservice';

/** Link types, checked against the object types they name and their join datasets' schemas (Catalog's). */
@Module({
    // Object types and Holocron inject link types back (Holocron: their keys, for its lookup indexes, which a save syncs).
    imports:     [LibraryModule, GatekeeperModule, forwardRef(() => ObjectTypeModule), forwardRef(() => HolocronModule), DatasetModule],
    controllers: [LinkTypeController],
    providers:   [LinkTypeService, LinkTypeRepository, LinkTypeTools],
    exports:     [LinkTypeService],
})
export class LinkTypeModule {}
