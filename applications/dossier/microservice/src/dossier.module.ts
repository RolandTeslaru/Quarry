import { Module } from '@nestjs/common';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { DossierController } from './controllers/http.controller';
import { DossierRepository } from './dossier.repository';
import { DossierService } from './dossier.service';

@Module({
    imports:     [LibraryModule],
    controllers: [DossierController],
    providers:   [DossierService, DossierRepository],
    exports:     [DossierService],
})
export class DossierModule {}
