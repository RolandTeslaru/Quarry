import { Module } from '@nestjs/common';
import { CatalogModule } from '@quarry/platform-kernel/services/Catalog/catalog.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { MediasetController } from './controllers/http.controller';
import { MediasetRepository } from './mediaset.repository';
import { MediasetService } from './mediaset.service';
import { ItemController } from './services/item/controllers/http.controller';
import { ItemRepository } from './services/item/item.repository';
import { ItemService } from './services/item/item.service';

@Module({
    imports:     [CatalogModule, LibraryModule],
    controllers: [MediasetController, ItemController],
    providers:   [MediasetService, MediasetRepository, ItemService, ItemRepository],
    exports:     [MediasetService],
})
export class MediasetModule {}
