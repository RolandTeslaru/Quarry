import { Module } from '@nestjs/common';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectExplorerController } from './controllers/http.controller';
import { ObjectExplorerTools } from './controllers/object-explorer.tools';
import { ObjectExplorerRepository } from './object-explorer.repository';
import { ObjectExplorerService } from './object-explorer.service';

@Module({
    imports:     [LibraryModule],
    controllers: [ObjectExplorerController],
    providers:   [ObjectExplorerService, ObjectExplorerRepository, ObjectExplorerTools],
    exports:     [ObjectExplorerService],
})
export class ObjectExplorerModule {}
