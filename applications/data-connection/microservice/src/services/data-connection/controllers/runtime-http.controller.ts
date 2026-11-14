import { Controller, Get, Param } from '@nestjs/common';
import { DataConnection } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { DataConnectionService } from '../data-connection.service';

import API = DataConnection.API.Runtime;
const SourceRidParam = new ZodPipe(DataConnection.Source.Rid);

/** `/api/data-connection/sources/…` for a running sync job's runtime, with the job's scoped token. Mirrors DataConnection.API.Runtime in @quarry/shared. */
@Controller('data-connection/sources')
export class DataConnectionRuntimeController {

    constructor(private readonly dataConnection: DataConnectionService) {}

    @Get(':rid/connection')
    public getConnection(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: DataConnection.Source.Rid,
    ): Promise<API.GetConnection.Response> {
        return this.dataConnection.getJobConnection(principal, rid);
    }
}
