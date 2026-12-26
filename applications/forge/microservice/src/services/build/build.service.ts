import { Injectable, NotFoundException } from '@nestjs/common';
import { Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { BuildRepository } from './build.repository';

import API   = Forge.API;
import Build = Forge.Build;

/** Reading builds. Starting, canceling and advancing one also changes its jobs, so those are ForgeService's. */
@Injectable()
export class BuildService {

    constructor(private readonly repository: BuildRepository) {}



    // 404 unless the principal can see it (RLS: discover on a target).
    public async get(principal: Principal, rid: Build.Rid): Promise<Build> {
        const build = await this.repository.get(principal, rid);

        if (!build)
            throw new NotFoundException('Not found');

        return build;
    }



    // RLS shows those with a target the principal can discover.
    public async list(principal: Principal, request: API.Build.List.Request): Promise<API.Build.List.Response> {
        return this.repository.list(principal, request);
    }
}
