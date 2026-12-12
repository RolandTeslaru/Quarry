import { Module } from '@nestjs/common';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ConstellationController } from './controllers/http.controller';
import { ConstellationRepository } from './constellation.repository';
import { ConstellationService } from './constellation.service';

@Module({
    imports:     [LibraryModule],
    controllers: [ConstellationController],
    providers:   [ConstellationService, ConstellationRepository],
    exports:     [ConstellationService],
})
export class ConstellationModule {}
