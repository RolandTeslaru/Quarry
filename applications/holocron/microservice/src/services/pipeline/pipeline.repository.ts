import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type Dataset, Holocron, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository } from '@quarry/platform-kernel/db/transactional';
import { HolocronDB } from '../../holocron.db';

import Pipeline   = Holocron.Pipeline;
import ObjectType = Ontology.ObjectType;

type StatusUpdate = Pick<Pipeline, 'status'> & Partial<
    Pick<Pipeline, 'buildRid' | 'liveVersion' | 'indexedAt' | 'error'>
>;

type BuildRid = NonNullable<Pipeline['buildRid']>;

@Injectable()
export class PipelineRepository extends Repository<HolocronDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<Pipeline | null> {

        const row = await this.trx
            .selectFrom('holocron.pipeline')
            .selectAll()
            .where('object_type_rid', '=', objectTypeRid)
            .executeTakeFirst();

        return row ? HolocronDB.Pipeline.toDomain(row) : null;
    }



    // The dataset may have been trashed since its recipe change was published.
    @Transactional()
    @Repository.Operation()
    public async getByMergedDataset(
        principal: Principal,
        @AllowTrashed() datasetRid: Dataset.Rid,
    ): Promise<Pipeline | null> {

        const row = await this.trx
            .selectFrom('holocron.pipeline')
            .selectAll()
            .where('merged_dataset_rid', '=', datasetRid)
            .executeTakeFirst();

        return row ? HolocronDB.Pipeline.toDomain(row) : null;
    }



    @Transactional()
    @Repository.Operation()
    public async ensureFirstVersion(
        principal:        Principal,
        objectTypeRid:    ObjectType.Rid,
        mergedDatasetRid: Dataset.Rid,
    ): Promise<void> {

        await this.trx
            .insertInto('holocron.pipeline')
            .values({
                object_type_rid:    objectTypeRid,
                latest_version:     Pipeline.FIRST_VERSION,
                merged_dataset_rid: mergedDatasetRid,
                status:             'idle',
            })
            .onConflict(conflict => conflict.column('object_type_rid').doUpdateSet({
                merged_dataset_rid: mergedDatasetRid,
            }))
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async setStatus(
        principal:     Principal,
        objectTypeRid: ObjectType.Rid,
        update:        StatusUpdate,
    ): Promise<Pipeline | null> {

        const { status, buildRid, liveVersion, indexedAt, error } = update;

        const row = await this.trx
            .updateTable('holocron.pipeline')
            .set({
                status,
                build_rid:    buildRid,
                live_version: liveVersion,
                indexed_at:   indexedAt,
                error,
            })
            .where('object_type_rid', '=', objectTypeRid)
            .returningAll()
            .executeTakeFirst();

        return row ? HolocronDB.Pipeline.toDomain(row) : null;
    }



    // A previous build can fail after a new one starts.
    @Transactional()
    @Repository.Operation()
    public async setFailed(principal: Principal, buildRid: BuildRid, error: string | null): Promise<Pipeline | null> {

        const row = await this.trx
            .updateTable('holocron.pipeline')
            .set({
                status: 'failed',
                error,
            })
            .where('build_rid', '=', buildRid)
            .returningAll()
            .executeTakeFirst();

        return row ? HolocronDB.Pipeline.toDomain(row) : null;
    }



    // A replacement: the newest version and its merged dataset, while the live one keeps serving.
    @Transactional()
    @Repository.Operation()
    public async setLatestVersion(
        principal:        Principal,
        objectTypeRid:    ObjectType.Rid,
        version:          Pipeline.Version,
        mergedDatasetRid: Dataset.Rid,
    ): Promise<void> {

        await this.trx
            .updateTable('holocron.pipeline')
            .set({
                latest_version:     version,
                merged_dataset_rid: mergedDatasetRid,
            })
            .where('object_type_rid', '=', objectTypeRid)
            .execute();
    }
}
