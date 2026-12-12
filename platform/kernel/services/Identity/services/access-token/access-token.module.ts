import { Module } from '@nestjs/common';
import { AccessTokenRepository } from './access-token.repository';
import { AccessTokenService } from './access-token.service';

@Module({
    providers: [AccessTokenService, AccessTokenRepository],
    exports:   [AccessTokenService],
})
export class AccessTokenModule {}
