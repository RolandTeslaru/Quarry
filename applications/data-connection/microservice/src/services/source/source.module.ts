import { Module } from '@nestjs/common';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { KeychainModule } from '@quarry/platform-kernel/services/Keychain/keychain.module';
import { SourceProbes } from './source-probes';
import { SourceService } from './source.service';
import { SourceRepository } from './source.repository';
import { SourceController } from './controllers/http.controller';

/**
 * Sources, and asking a source system something (SourceProbes), with its Keychain credential (KeychainService).
 */
@Module({
    imports:     [LibraryModule, KeychainModule],
    controllers: [SourceController],
    providers:   [SourceProbes, SourceService, SourceRepository],
    exports:     [SourceService],
})
export class SourceModule {}
