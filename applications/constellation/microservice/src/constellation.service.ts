import { Injectable, NotFoundException } from '@nestjs/common';
import { Constellation, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { ConstellationRepository } from './constellation.repository';

import API = Constellation.API;

const SERVICE = Principal.SELF('constellation');

@Injectable()
export class ConstellationService {

    constructor(private readonly repository: ConstellationRepository) {}



    public async create(principal: Principal, request: API.Create.Request): Promise<Constellation> {
        const { name, description, parentRid } = request;

        return this.repository.create(principal, {
            rid: Constellation.createRid(),
            name,
            description,
            parentRid,
        });
    }



    public async list(principal: Principal): Promise<Constellation[]> {
        return this.repository.list(principal);
    }



    public async get(principal: Principal, rid: Constellation.Rid): Promise<Constellation> {

        const constellation = await this.repository.get(principal, rid);

        if (!constellation)
            throw new NotFoundException('Not found');

        return constellation;
    }



    @RequireUserPrincipal('Only users open pages')
    public async open(
        principal:   Principal.User,
        rid:         Constellation.Rid,
        application: Platform.Application.Id,
    ): Promise<Constellation> {

        const constellation = await this.repository.open(principal, rid, application);

        if (!constellation)
            throw new NotFoundException('Not found');

        return constellation;
    }



    @Purges('constellation')
    private async purge(rid: Constellation.Rid): Promise<void> {
        await this.repository.delete(SERVICE, rid);
    }
}
