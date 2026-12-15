import { Module } from '@nestjs/common';
import { CatalogModule } from '@quarry/platform-kernel/services/Catalog/catalog.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { MediasetController } from './controllers/http.controller';
import { MediasetTools } from './controllers/mediaset.tools';
import { MediasetRepository } from './mediaset.repository';
import { MediasetService } from './mediaset.service';
import { ItemController } from './services/item/controllers/http.controller';
import { ItemRepository } from './services/item/item.repository';
import { ItemService } from './services/item/item.service';
import { ThumbnailController } from './services/thumbnail/controllers/http.controller';
import { ThumbnailService } from './services/thumbnail/thumbnail.service';

@Module({
    imports:     [CatalogModule, LibraryModule],
    controllers: [MediasetController, ItemController, ThumbnailController],
    providers:   [
        MediasetTools,
        MediasetService,
        MediasetRepository,
        ItemService,
        ItemRepository,
        ThumbnailService,
    ],
    exports:     [MediasetService],
})
export class MediasetModule {}
