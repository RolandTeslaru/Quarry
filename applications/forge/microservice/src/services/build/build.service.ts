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



    // Newest first; RLS shows those with a target the principal can discover.
    public async list(principal: Principal, query: API.ListBuilds.Query): Promise<API.ListBuilds.Response> {

        const { limit } = query;

        // One more than a page: if it comes back, there's a next page.
        const builds = await this.repository.list(principal, {
            ...query,
            limit: limit + 1,
        });

        const page = builds.slice(0, limit);
        let nextBefore: Build.Rid | null = null;

        if (builds.length > limit)
            nextBefore = page[page.length - 1].rid;

        return {
            builds: page,
            nextBefore,
        };
    }
}
