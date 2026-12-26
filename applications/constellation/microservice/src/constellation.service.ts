import { Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Constellation, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { ConstellationRepository } from './constellation.repository';

import API = Constellation.API;

const SERVICE = Principal.SELF('constellation');

@Injectable()
export class ConstellationService {

    public constructor(private readonly repository: ConstellationRepository) {}



    @Transactional()
    public async create(principal: Principal, request: API.Create.Request): Promise<Constellation> {
        const { name, description, parentRid } = request;

        return this.repository.create(principal, {
            rid: Constellation.createRid(),
            name,
            description,
            parentRid,
        });
    }



    @Transactional()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {
        return this.repository.list(principal, request);
    }



    @Transactional()
    public async get(principal: Principal, rid: Constellation.Rid): Promise<Constellation> {

        const constellation = await this.repository.get(principal, rid);

        if (!constellation)
            throw new NotFoundException('Not found');

        return constellation;
    }



    @RequireUserPrincipal('Only users open pages')
    @Transactional()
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



    @Transactional()
    public async save(principal: Principal, rid: Constellation.Rid, request: API.Save.Request): Promise<Constellation> {

        await this.repository.save(principal, rid, request);

        return this.get(principal, rid);
    }



    @Purges('constellation')
    @Transactional()
    private async purge(rid: Constellation.Rid): Promise<void> {
        await this.repository.delete(SERVICE, rid);
    }
}
