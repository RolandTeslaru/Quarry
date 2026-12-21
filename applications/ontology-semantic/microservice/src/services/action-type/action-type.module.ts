import { Module } from '@nestjs/common';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { LinkTypeModule } from '../link-type/link-type.module';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { ActionTypeRepository } from './action-type.repository';
import { ActionTypeService } from './action-type.service';
import { ActionTypeController } from './controllers/http.controller';
import { ActionTypeTools } from './controllers/action-type.tools';

// Action types, checked against their object types (ObjectTypeService) when saved.
@Module({
    imports:     [LibraryModule, GatekeeperModule, ObjectTypeModule, LinkTypeModule],
    controllers: [ActionTypeController],
    providers:   [ActionTypeService, ActionTypeRepository, ActionTypeTools],
    exports:     [ActionTypeService],
})
export class ActionTypeModule {}
