import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { OSEnvironment } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { json } from '@quarry/platform-kernel/db/table';
import { OSEnvironmentDB } from './os-environment.db';

import Stable = OSEnvironment.Environ.Stable;

/** os_environment.environ: stable environs only, so far. */
@Injectable()
export class EnvironRepository extends Repository(OSEnvironmentDB.database) {



    @Transactional()
    public async get(principal: Principal, rid: OSEnvironment.Environ.Rid): Promise<Stable | null> {

        const row = await this.trx
            .selectFrom('os_environment.environ')
            .selectAll()
            .where('rid', '=', rid)
            .executeTakeFirst();

        return row ? OSEnvironmentDB.Environ.toDomain(row) : null;
    }



    @Transactional()
    public async getByKey(principal: Principal, owner: OSEnvironment.Environ.Owner, key: Stable.Key): Promise<Stable | null> {

        const row = await this.trx
            .selectFrom('os_environment.environ')
            .selectAll()
            .where('owner', '=', owner)
            .where('key', '=', key)
            .executeTakeFirst();

        return row ? OSEnvironmentDB.Environ.toDomain(row) : null;
    }



    // `creating`, or null if another request inserted the owner's key first.
    @Transactional()
    public async insert(
        principal: Principal,
        values:    Pick<Stable, 'owner' | 'key' | 'image' | 'specHash' | 'compute' | 'idleMinutes' | 'nodeRid'>,
    ): Promise<Stable | null> {

        const row = await this.trx
            .insertInto('os_environment.environ')
            .values({
                rid:          OSEnvironment.Environ.createRid(),
                owner:        values.owner,
                key:          values.key,
                image:        values.image,
                spec_hash:    values.specHash,
                compute:      json(values.compute),
                idle_minutes: values.idleMinutes,
                node_rid:     values.nodeRid,
            })
            .onConflict(conflict => conflict.columns(['owner', 'key']).doNothing())
            .returningAll()
            .executeTakeFirst();

        return row ? OSEnvironmentDB.Environ.toDomain(row) : null;
    }



    // Its new spec, `creating` from now: null if another request is materializing it already.
    @Transactional()
    public async startRematerializing(
        principal: Principal,
        rid:       OSEnvironment.Environ.Rid,
        values:    Pick<Stable, 'image' | 'specHash' | 'compute' | 'idleMinutes'>,
    ): Promise<Stable | null> {

        const row = await this.trx
            .updateTable('os_environment.environ')
            .set({
                image:        values.image,
                spec_hash:    values.specHash,
                compute:      json(values.compute),
                idle_minutes: values.idleMinutes,
                state:        'creating',
                failure:      null,
            })
            .where('rid', '=', rid)
            .where('state', '!=', 'creating')
            .returningAll()
            .executeTakeFirst();

        return row ? OSEnvironmentDB.Environ.toDomain(row) : null;
    }



    @Transactional()
    public async setLimits(
        principal: Principal,
        rid:       OSEnvironment.Environ.Rid,
        values:    Pick<Stable, 'compute' | 'idleMinutes'>,
    ): Promise<Stable> {

        const row = await this.trx
            .updateTable('os_environment.environ')
            .set({
                compute:      json(values.compute),
                idle_minutes: values.idleMinutes,
            })
            .where('rid', '=', rid)
            .returningAll()
            .executeTakeFirstOrThrow();

        return OSEnvironmentDB.Environ.toDomain(row);
    }



    // A state reached counts as activity: a stopped environ just started isn't idle.
    @Transactional()
    public async setState(principal: Principal, rid: OSEnvironment.Environ.Rid, state: Stable.State, failure: Stable['failure'] = null): Promise<Stable> {

        const row = await this.trx
            .updateTable('os_environment.environ')
            .set({
                state,
                failure:        failure ? json(failure) : null,
                last_active_at: new Date(),
            })
            .where('rid', '=', rid)
            .returningAll()
            .executeTakeFirstOrThrow();

        return OSEnvironmentDB.Environ.toDomain(row);
    }



    @Transactional()
    public async touch(principal: Principal, rid: OSEnvironment.Environ.Rid): Promise<void> {
        await this.trx
            .updateTable('os_environment.environ')
            .set({ last_active_at: new Date() })
            .where('rid', '=', rid)
            .execute();
    }



    // Running, and no exec for longer than its idle minutes.
    @Transactional()
    public async listIdle(principal: Principal): Promise<Stable[]> {

        const rows = await this.trx
            .selectFrom('os_environment.environ')
            .selectAll()
            .where('state', '=', 'running')
            .where(sql<boolean>`last_active_at < now() - make_interval(mins => idle_minutes)`)
            .execute();

        return rows.map(OSEnvironmentDB.Environ.toDomain);
    }
}
