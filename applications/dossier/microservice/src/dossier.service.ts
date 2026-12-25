import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Dossier, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { DossierRepository } from './dossier.repository';

import API = Dossier.API;

const SERVICE = Principal.SELF('dossier');

@Injectable()
export class DossierService {

    public constructor(
        private readonly repository: DossierRepository,
        private readonly gatekeeper: GatekeeperService,
    ) {}



    @Transactional()
    public async create(principal: Principal, request: API.Create.Request): Promise<Dossier> {
        const { name, description, parentRid } = request;

        return this.repository.create(principal, {
            rid: Dossier.createRid(),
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
    public async get(principal: Principal, rid: Dossier.Rid): Promise<Dossier> {

        const dossier = await this.repository.get(principal, rid);

        if (!dossier)
            throw new NotFoundException('Not found');

        return dossier;
    }



    @RequireUserPrincipal('Only users open pages')
    @Transactional()
    public async open(
        principal:   Principal.User,
        rid:         Dossier.Rid,
        application: Platform.Application.Id,
    ): Promise<API.Open.Response> {

        const dossier = await this.repository.open(principal, rid, application);

        if (!dossier)
            throw new NotFoundException('Not found');

        const canWrite = await this.gatekeeper.can(principal, 'write', rid);

        return {
            dossier,
            canWrite,
        };
    }



    // Gated, so an update that matches nothing can only mean a newer revision.
    @SecurityGate('write')
    @Transactional()
    public async save(principal: Principal, rid: Dossier.Rid, request: API.Save.Request): Promise<API.Save.Response> {

        const saved = await this.repository.save(principal, rid, request);

        if (!saved)
            throw new ConflictException('This dossier was changed somewhere else');

        return saved;
    }



    @Purges('dossier')
    @Transactional()
    private async purge(rid: Dossier.Rid): Promise<void> {
        await this.repository.delete(SERVICE, rid);
    }
}
