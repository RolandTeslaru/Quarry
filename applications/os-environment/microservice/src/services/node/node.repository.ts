import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { OSEnvironment } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { OSEnvironmentDB } from '../os-environment/os-environment.db';

/** os_environment.node. */
@Injectable()
export class NodeRepository extends Repository(OSEnvironmentDB.database) {



    // By name: the row it had, its URL updated, or a new one. Registering counts as being seen.
    @Transactional()
    public async register(principal: Principal, request: OSEnvironment.API.AudienceNode.Register.Request): Promise<OSEnvironment.Node> {

        const { name, url } = request;
        const now           = new Date();

        const row = await this.trx
            .insertInto('os_environment.node')
            .values({
                rid:           OSEnvironment.Node.createRid(),
                name,
                url,
                registered_at: now,
                last_seen_at:  now,
            })
            .onConflict(conflict => conflict.column('name').doUpdateSet({
                url,
                registered_at: now,
                last_seen_at:  now,
            }))
            .returningAll()
            .executeTakeFirstOrThrow();

        return OSEnvironmentDB.Node.toDomain(row);
    }



    @Transactional()
    public async get(principal: Principal, rid: OSEnvironment.Node.Rid): Promise<OSEnvironment.Node> {

        const row = await this.trx
            .selectFrom('os_environment.node')
            .selectAll()
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow();

        return OSEnvironmentDB.Node.toDomain(row);
    }



    // Every node, the most recently seen first.
    @Transactional()
    public async list(principal: Principal): Promise<OSEnvironment.Node[]> {

        const rows = await this.trx
            .selectFrom('os_environment.node')
            .selectAll()
            .orderBy('last_seen_at', sql`desc nulls last`)
            .execute();

        return rows.map(OSEnvironmentDB.Node.toDomain);
    }



    // Null if the service doesn't know the node.
    @Transactional()
    public async heartbeat(principal: Principal, rid: OSEnvironment.Node.Rid): Promise<OSEnvironment.Node | null> {

        const row = await this.trx
            .updateTable('os_environment.node')
            .set({ last_seen_at: new Date() })
            .where('rid', '=', rid)
            .returningAll()
            .executeTakeFirst();

        return row ? OSEnvironmentDB.Node.toDomain(row) : null;
    }
}
