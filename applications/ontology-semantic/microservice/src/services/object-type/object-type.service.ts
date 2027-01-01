import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type Dataset, Foundations, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { DatasetService } from '@quarry/datasets-microservice';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { ObjectTypeRepository } from './object-type.repository';

import API          = Ontology.API.ObjectType;
import DurableEvent = Ontology.DurableEvent;
import ObjectType   = Ontology.ObjectType;
import Validation   = Ontology.Validation.ObjectType;

// What get may leave out.
export interface GetOptions {
    readonly includeMappingHealth?: boolean;     // false: the object type alone, without reading its backing dataset's schema
}

// What getMany may leave out.
export interface GetManyOptions {
    readonly requireAll?: boolean;      // a 404 unless the principal can read every one
}

@Injectable()
export class ObjectTypeService {

    public constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly repository: ObjectTypeRepository,
        private readonly datasets:   DatasetService,

        @InjectDurableEvent(DurableEvent.ObjectTypeCreated)
        private readonly createdEvent: DurableEventHandle<typeof DurableEvent.ObjectTypeCreated>,

        @InjectDurableEvent(DurableEvent.ObjectTypeReplaced)
        private readonly replacedEvent: DurableEventHandle<typeof DurableEvent.ObjectTypeReplaced>,

        @InjectDurableEvent(DurableEvent.ObjectTypeInitializationRetried)
        private readonly retriedEvent: DurableEventHandle<typeof DurableEvent.ObjectTypeInitializationRetried>,
    ) {}



    // ── Definitions ──────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional()
    public async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {

        await this.gatekeeper.assert(principal, 'read', request.backingDatasetRid);

        const schemas  = await this.datasets.getSchemas(principal, [request.backingDatasetRid]);
        const schema   = schemas[request.backingDatasetRid];
        const problems = Validation.validate(request, schema);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const objectType = await this.repository.create(principal, {
            ...request,
            rid:         ObjectType.createRid(),
            ontologyRid: Ontology.DEFAULT_RID,
        });

        await this.createdEvent.publish([{
            eventId: objectType.rid,
            payload: {
                objectTypeRid: objectType.rid,
                before:        null,
            },
        }]);

        return {
            objectType,
            mappingHealth: Validation.getMappingHealth(objectType, schema),
        };
    }



    // Dataset updates only start builds once initialization has finished.
    @Transactional()
    public async getAllInitializedByDataset(
        principal:  Principal,
        datasetRid: Dataset.Rid,
    ): Promise<ObjectType[]> {
        return this.repository.getAllInitializedByDataset(principal, datasetRid);
    }



    // Every live one the principal can read, in full: finding a path needs them all.
    @Transactional()
    public async getAll(principal: Principal): Promise<ObjectType[]> {
        return this.repository.getAll(principal);
    }



    @Transactional()
    public async list(principal: Principal, request: Partial<API.List.Request> = {}): Promise<API.List.Response> {
        return this.repository.list(principal, API.List.Request.parse(request));
    }



    @Transactional()
    public async getNeighbors(principal: Principal, request: API.GetNeighbors.Request): Promise<API.GetNeighbors.Response> {

        await this.gatekeeper.assertAll(principal, 'read', request.fromObjectTypeRids);

        return this.repository.getNeighbors(principal, request);
    }



    @Transactional()
    public async getMetas(
        principal:      Principal,
        objectTypeRids: Iterable<ObjectType.Rid>,
    ): Promise<API.Meta.GetMany.Response> {

        const metas = await this.repository.getMetas(principal, objectTypeRids);

        return {
            objectTypes: Object.fromEntries(metas.map(meta => [meta.rid, meta])),
        };
    }



    @Transactional()
    public async getMany(
        principal: Principal,
        rids:      ObjectType.Rid[],
        options:   GetManyOptions = {},
    ): Promise<Record<ObjectType.Rid, ObjectType>> {

        const objectTypes = await this.repository.getMany(principal, rids);

        if (options.requireAll && rids.some(rid => !objectTypes[rid]))
            throw new NotFoundException('Not found');

        return objectTypes;
    }



    public async getMappingHealth(
        principal:   Principal,
        objectTypes: Record<ObjectType.Rid, ObjectType>,
    ): Promise<Record<ObjectType.Rid, Validation.MappingHealth>> {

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



    public async get(principal: Principal, rid: ObjectType.Rid): Promise<API.Get.Response>;
    public async get(
        principal: Principal,
        rid:       ObjectType.Rid,
        options:   { includeMappingHealth: false },
    ): Promise<Pick<API.Get.Response, 'objectType'>>;
    @Transactional()
    public async get(
        principal: Principal,
        rid:       ObjectType.Rid,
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
    @Transactional()
    public async replace(
        principal: Principal,
        rid:       ObjectType.Rid,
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

        await this.replacedEvent.publish([{
            eventId: Foundations.uuidv7(),
            payload: {
                objectTypeRid: rid,
                before,
            },
        }]);

        return {
            objectType,
            mappingHealth: Validation.getMappingHealth(objectType, schema),
        };
    }



    // ── Initialization ───────────────────────────────────────────────────────────────────────────────────────────────

    @SecurityGate('write')
    @Transactional()
    public async retryInitialization(
        principal: Principal.User,
        rid:       ObjectType.Rid,
    ): Promise<API.RetryInitialization.Response> {

        const pending = await this.repository.retryInitialization(principal, rid);

        if (!pending)
            throw new ConflictException('Only a failed initialization can be retried');

        await this.retriedEvent.publish([{
            eventId: Foundations.uuidv7(),
            payload: {
                objectTypeRid: rid,
                before:        null,
            },
        }]);

        return this.get(principal, rid, { includeMappingHealth: false });
    }



    @Transactional()
    public async finishInitialization(
        principal: Principal.Service,
        rid:       ObjectType.Rid,
        error:     string | null,
    ): Promise<void> {
        await this.repository.finishInitialization(principal, rid, error);
    }
}
