import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type Dataset, Holocron, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository } from '@quarry/platform-kernel/db/transactional';
import { HolocronDB } from '../../holocron.db';

import Pipeline = Holocron.Pipeline;
import ObjectType = Ontology.ObjectType;


// A status change: the status, and the fields that come with it.
type StatusUpdate = Pick<Pipeline, 'status'> & Partial<Pick<Pipeline, 'buildRid' | 'liveVersion' | 'indexedAt' | 'error'>>;

type BuildRid = NonNullable<Pipeline['buildRid']>;


// holocron.pipeline: each object type's pipeline, kept by Holocron's account. Row-level security lets a user read
// those of the object types they may read; only Holocron writes them (holocron.i_am_holocron).
@Injectable()
export class PipelineRepository extends Repository<HolocronDB.Tables> {

    // Null if the object type has none yet.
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



    // The pipeline whose latest version writes this dataset: null if none does, an older version or another's. A dataset
    // trashed or purged since its event was published writes no pipeline's: null, not a 404.
    @Transactional()
    @Repository.Operation()
    public async getByMergedDataset(principal: Principal, @AllowTrashed() datasetRid: Dataset.Rid): Promise<Pipeline | null> {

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



    // The latest run's status, and what comes with it: its build when it starts, the live version and when once it
    // succeeds, why once it fails. A field left out keeps its value. The pipeline as it is after.
    @Transactional()
    @Repository.Operation()
    public async setStatus(principal: Principal, objectTypeRid: ObjectType.Rid, update: StatusUpdate): Promise<Pipeline | null> {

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



    // Its latest version live: the generation job committed it. The pipeline as it is after.
    @Transactional()
    @Repository.Operation()
    public async setIndexed(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<Pipeline | null> {

        const row = await this.trx
            .updateTable('holocron.pipeline')
            .set(eb => ({
                status:       'indexed',
                live_version: eb.ref('latest_version'),
                indexed_at:   new Date(),
                error:        null,
            }))
            .where('object_type_rid', '=', objectTypeRid)
            .returningAll()
            .executeTakeFirst();

        return row ? HolocronDB.Pipeline.toDomain(row) : null;
    }



    // The pipeline whose latest run is this build failed, with why: as it is after. A build no pipeline runs now: null.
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
