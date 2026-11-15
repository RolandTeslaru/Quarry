import { Module } from '@nestjs/common';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ExplorationRepository } from './exploration.repository';
import { ExplorationService } from './exploration.service';
import { ExplorationController } from './controllers/http.controller';

/**
 * The Lineage Explorer application (docs/design/lineage.md): saved explorations, and their graphs from the
 * Library. Nothing of it is for other applications.
 */
@Module({
    imports:     [LibraryModule],
    controllers: [ExplorationController],
    providers:   [ExplorationService, ExplorationRepository],
})
export class ExplorationModule {}
