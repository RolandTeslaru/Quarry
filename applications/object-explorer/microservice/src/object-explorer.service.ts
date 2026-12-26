import { Injectable, NotFoundException } from '@nestjs/common';
import { ObjectExplorer, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { ObjectExplorerRepository } from './object-explorer.repository';

import API         = ObjectExplorer.API.Exploration;
import Exploration = ObjectExplorer.Exploration;

const SERVICE = Principal.SELF('object-explorer');

@Injectable()
export class ObjectExplorerService {

    constructor(private readonly repository: ObjectExplorerRepository) {}



    public async create(principal: Principal, request: API.Create.Request): Promise<Exploration> {
        const { name, description, parentRid } = request;

        return this.repository.create(principal, {
            rid: Exploration.createRid(),
            name,
            description,
            parentRid,
        });
    }



    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {
        return this.repository.list(principal, request);
    }



    public async get(principal: Principal, rid: Exploration.Rid): Promise<Exploration> {

        const exploration = await this.repository.get(principal, rid);

        if (!exploration)
            throw new NotFoundException('Not found');

        return exploration;
    }



    @RequireUserPrincipal('Only users open pages')
    public async open(
        principal:   Principal.User,
        rid:         Exploration.Rid,
        application: Platform.Application.Id,
    ): Promise<Exploration> {

        const exploration = await this.repository.open(principal, rid, application);

        if (!exploration)
            throw new NotFoundException('Not found');

        return exploration;
    }



    @Purges('object-exploration')
    private async purge(rid: Exploration.Rid): Promise<void> {
        await this.repository.delete(SERVICE, rid);
    }
}
