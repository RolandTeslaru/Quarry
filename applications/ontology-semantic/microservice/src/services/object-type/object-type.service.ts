import { BadRequestException, Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { type Dataset, type Holocron, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { DatasetService } from '@quarry/datasets-microservice';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { HolocronService } from '@quarry/holocron-microservice';
import { ObjectTypeRepository } from './object-type.repository';

import API        = Ontology.API.ObjectType;
import Validation = Ontology.Validation.ObjectType;

// Undoing a creation is the service's: a user may trash an object type, never delete its rows.
const ONTOLOGY = Principal.SELF('ontology.object-type');

// What get may leave out.
export interface GetOptions {
    readonly includeMappingHealth?: boolean;     // false: the object type alone, without reading its backing dataset's schema
}

// What getMany may leave out.
export interface GetManyOptions {
    readonly requireAll?: boolean;      // a 404 unless the principal can read every one
}

/**
 * Object types (docs/design/ontology.md §4): created in the default ontology, checked against their
 * backing dataset's schema (Catalog's) when saved, and read with each property's mapping health against
 * it now. Rows are plain, so row-level security decides who may read or change one.
 *
 * Each has a pipeline (Holocron's): its first version when it's created, a replacement when a save changes what
 * the pipeline reads. Holocron reads object types too, so the two inject each other (forwardRef).
 */
@Injectable()
export class ObjectTypeService {

    public constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly repository: ObjectTypeRepository,
        private readonly datasets:   DatasetService,

        @Inject(forwardRef(() => HolocronService))
        private readonly holocron:   HolocronService,
    ) {}



    /** Needs write on the parent folder (RLS, on the library row) and read on the backing dataset. */
    public async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {

        await this.gatekeeper.assert(principal, 'read', request.backingDatasetRid);

        const schemas  = await this.datasets.getSchemas(principal, [request.backingDatasetRid]);
        const schema   = schemas[request.backingDatasetRid];
        const problems = Validation.validate(request, schema);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const objectType = await this.repository.create(principal, {
            ...request,
            rid:         Ontology.ObjectType.createRid(),
            ontologyRid: Ontology.DEFAULT_RID,
        });

        // A saved object type always has its pipeline: one whose pipeline fails is deleted again, its name free.
        try {
            await this.holocron.objectType.initialize(objectType);
        }
        catch (error) {
            await this.repository.delete(ONTOLOGY, objectType.rid);

            throw error;
        }

        return {
            objectType,
            mappingHealth: Validation.getMappingHealth(objectType, schema),
        };
    }



    // The object types backed by this dataset: those an update to it should index again.
    public async listByBackingDataset(principal: Principal, datasetRid: Dataset.Rid): Promise<Ontology.ObjectType[]> {
        return this.repository.listByBackingDataset(principal, datasetRid);
    }



    public async list(principal: Principal): Promise<API.List.Response> {

        const objectTypes = await this.repository.list(principal);

        return { objectTypes };
    }



    // A page of the object types the principal can read, as meta: a picker's list.
    public async listMeta(principal: Principal, query: API.Meta.List.Query): Promise<API.Meta.List.Response> {

        const rows        = await this.repository.listMeta(principal, query);
        const objectTypes = rows.slice(0, query.limit);
        const hasMore     = rows.length > query.limit;

        return {
            objectTypes,
            nextOffset: hasMore ? query.offset + objectTypes.length : null,
        };
    }



    // These object types as meta, by RID: one the principal can't read is left out.
    public async getMetas(principal: Principal, { rids }: API.Meta.GetMany.Request): Promise<API.Meta.GetMany.Response> {

        const metas = await this.repository.getMetas(principal, rids);

        return {
            objectTypes: Object.fromEntries(metas.map(meta => [meta.rid, meta])),
        };
    }



    // These object types, by RID: one the principal can't read is left out, unless requireAll.
    public async getMany(
        principal: Principal,
        rids:      Ontology.ObjectType.Rid[],
        options:   GetManyOptions = {},
    ): Promise<Record<Ontology.ObjectType.Rid, Ontology.ObjectType>> {

        const objectTypes = await this.repository.getMany(principal, rids);

        if (options.requireAll && rids.some(rid => !objectTypes[rid]))
            throw new NotFoundException('Not found');

        return objectTypes;
    }



    // Each one's properties' mapping health against its backing dataset now, by RID.
    public async getMappingHealth(
        principal:   Principal,
        objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType>,
    ): Promise<Record<Ontology.ObjectType.Rid, Validation.MappingHealth>> {

        const all         = Object.values(objectTypes);
        const datasetRids = all.map(objectType => objectType.backingDatasetRid);

        const schemas = await this.datasets.getSchemas(principal, datasetRids);

        return Object.fromEntries(
            all.map(objectType => [
                objectType.rid,
                Validation.getMappingHealth(objectType, schemas[objectType.backingDatasetRid]),
            ]),
        );
    }



    /** The object type, and each property's mapping health against its backing dataset now unless left out. */
    public async get(principal: Principal, rid: Ontology.ObjectType.Rid): Promise<API.Get.Response>;
    public async get(
        principal: Principal,
        rid:       Ontology.ObjectType.Rid,
        options:   { includeMappingHealth: false },
    ): Promise<Pick<API.Get.Response, 'objectType'>>;
    public async get(
        principal: Principal,
        rid:       Ontology.ObjectType.Rid,
        options:   GetOptions = {},
    ): Promise<API.Get.Response | Pick<API.Get.Response, 'objectType'>> {

        const objectType = await this.repository.get(principal, rid);

        if (!objectType)
            throw new NotFoundException('Not found');

        if (options.includeMappingHealth === false)
            return { objectType };

        const schemas = await this.datasets.getSchemas(principal, [objectType.backingDatasetRid]);

        return {
            objectType,
            mappingHealth: Validation.getMappingHealth(objectType, schemas[objectType.backingDatasetRid]),
        };
    }



    /**
     * Needs write on it — asserted first: under RLS alone a reader's replace would match no rows and read as
     * not found — and read on its backing dataset, the new one if it changes.
     */
    public async replace(
        principal: Principal,
        rid:       Ontology.ObjectType.Rid,
        request:   API.Replace.Request,
    ): Promise<API.Replace.Response> {

        await this.gatekeeper.assert(principal, 'write', rid);
        await this.gatekeeper.assert(principal, 'read', request.backingDatasetRid);

        const schemas  = await this.datasets.getSchemas(principal, [request.backingDatasetRid]);
        const schema   = schemas[request.backingDatasetRid];
        const problems = Validation.validate(request, schema);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const { objectType: before } = await this.get(principal, rid, { includeMappingHealth: false });

        const objectType = await this.repository.replace(principal, rid, request);

        await this.holocron.objectType.replace(before, objectType);

        return {
            objectType,
            mappingHealth: Validation.getMappingHealth(objectType, schema),
        };
    }



    // ── Indexation ───────────────────────────────────────────────────────────────────────────────────────────────────

    public async getIndexation(
        principal: Principal,
        rid:       Ontology.ObjectType.Rid,
    ): Promise<Holocron.API.Indexation.Get.Response> {
        return { pipeline: await this.holocron.objectType.getPipeline(principal, rid) };
    }



    public startIndexation(principal: Principal, rid: Ontology.ObjectType.Rid): Promise<void> {
        return this.holocron.objectType.startIndexation(principal, rid);
    }
}
