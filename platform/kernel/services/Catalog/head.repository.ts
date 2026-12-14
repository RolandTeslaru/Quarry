import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Foundations, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository } from '@quarry/platform-kernel/db/transactional';
import type { CatalogDB } from './catalog.db';



@Injectable()
export class HeadRepository extends Repository<CatalogDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async create(
        principal: Principal,
        targetRid: Library.Resource.Rid,
        branch:    Foundations.Branch,
    ): Promise<Catalog.Head> {

        const row = await this.trx
            .insertInto('catalog.head')
            .values({
                target_rid: targetRid,
                branch,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return {
            targetRid:    row.target_rid,
            branch:       row.branch,
            lastSequence: row.last_sequence,
            createdAt:    row.created_at,
        };
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() targetRid: Library.Resource.Rid): Promise<void> {
        await this.trx
            .deleteFrom('catalog.head')
            .where('target_rid', '=', targetRid)
            .execute();
    }
}
