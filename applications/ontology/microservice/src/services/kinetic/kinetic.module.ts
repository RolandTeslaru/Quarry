import { Module } from '@nestjs/common';
import { ActionTypeModule } from '../action-type/action-type.module';
import { HolocronModule } from '../holocron/holocron.module';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { KineticController } from './controllers/http.controller';
import { KineticTools } from './controllers/kinetic.tools';
import { KineticService } from './kinetic.service';

// Kinetics: running action types (ActionTypeService) into Holocron's edit queue (HolocronService).
@Module({
    imports:     [ActionTypeModule, ObjectTypeModule, HolocronModule],
    controllers: [KineticController],
    providers:   [KineticService, KineticTools],
})
export class KineticModule {}
