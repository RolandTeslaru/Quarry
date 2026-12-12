import { Module } from '@nestjs/common';
import { IdentityService } from './identity.service';
import { UserRepository } from './user.repository';
import { GroupRepository } from './group.repository';
import { AccessTokenModule } from './services/access-token/access-token.module';

@Module({
    imports:   [AccessTokenModule],
    providers: [IdentityService, UserRepository, GroupRepository],
    exports:   [IdentityService],
})
export class IdentityModule {}
