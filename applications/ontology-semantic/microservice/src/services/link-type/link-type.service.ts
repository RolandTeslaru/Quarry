import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Foundations, Ontology } from '@quarry/shared/domain';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { DatasetService } from '@quarry/datasets-microservice';
import { ObjectTypeService } from '../object-type/object-type.service';
import { LinkTypeRepository, type LinkTypeDefinition } from './link-type.repository';

import API        = Ontology.API.LinkType;
import LinkType   = Ontology.LinkType;
import ObjectType = Ontology.ObjectType;
import Property   = Ontology.Property;
import Validation = Ontology.Validation;

const LINK_NAMES = Principal.SELF('ontology.link-names');
const ONTOLOGY   = Principal.SELF('ontology.link-type');

@Injectable()
export class LinkTypeService {

    public constructor(
        private readonly gatekeeper:  GatekeeperService,
        private readonly library:     LibraryService,
        private readonly repository:  LinkTypeRepository,
        private readonly objectTypes: ObjectTypeService,
        private readonly datasets:    DatasetService,

        @InjectDurableEvent(Ontology.DurableEvent.LinkTypeChanged)
        private readonly changedEvent: DurableEventHandle<typeof Ontology.DurableEvent.LinkTypeChanged>,
    ) {}



    @Transactional()
    public async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {

        if (request.backing.kind === 'dataset')
            await this.gatekeeper.assert(principal, 'read', request.backing.datasetRid);

        const context = await this.getContext(principal, request);

        for (const objectTypeRid of LinkType.getObjectTypeRids(request))
            if (!context.objectTypes[objectTypeRid])
                throw new NotFoundException(`Object type ${objectTypeRid} not found`);

        const sideObjectTypes = [request.sides.from.objectTypeRid, request.sides.to.objectTypeRid];
        const taken           = await this.repository.getTakenApiNames(LINK_NAMES, sideObjectTypes, null);
        const problems        = Validation.LinkType.validate(request, context, taken);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const from = context.objectTypes[request.sides.from.objectTypeRid];
        const to   = context.objectTypes[request.sides.to.objectTypeRid];

        const linkType = await this.repository.create(principal, {
            ...request,
            rid:         LinkType.createRid(),
            name:        request.name ?? `${from.name} ↔ ${to.name}`,
            ontologyRid: Ontology.DEFAULT_RID,
        });

        await this.publishChange(LinkType.getObjectTypeRids(linkType));

        return {
            linkType,
            mappingHealth: Validation.LinkType.getMappingHealth(linkType, context),
        };
    }



    @Transactional()
    public async getMany(
        principal: Principal,
        rids:      LinkType.Rid[],
    ): Promise<Record<LinkType.Rid, LinkType>> {

        const links = await this.repository.getMany(principal, rids);

        return Object.fromEntries(links.map(link => [link.rid, link]));
    }



    @Transactional()
    public async get(principal: Principal, rid: LinkType.Rid): Promise<API.Get.Response> {

        const linkType = await this.getDefinition(principal, rid);

        const context = await this.getContext(principal, linkType);

        return {
            linkType,
            mappingHealth: Validation.LinkType.getMappingHealth(linkType, context),
        };
    }



    // Needs write on it — asserted first, as for object types — and read on everything its new definition names.
    @Transactional()
    public async replace(
        principal: Principal,
        rid:       LinkType.Rid,
        request:   API.Replace.Request,
    ): Promise<API.Replace.Response> {

        await this.gatekeeper.assert(principal, 'write', rid);

        if (request.backing.kind === 'dataset')
            await this.gatekeeper.assert(principal, 'read', request.backing.datasetRid);

        const context = await this.getContext(principal, request);

        for (const objectTypeRid of LinkType.getObjectTypeRids(request))
            if (!context.objectTypes[objectTypeRid])
                throw new NotFoundException(`Object type ${objectTypeRid} not found`);

        const sideObjectTypes = [request.sides.from.objectTypeRid, request.sides.to.objectTypeRid];
        const taken           = await this.repository.getTakenApiNames(LINK_NAMES, sideObjectTypes, rid);
        const problems        = Validation.LinkType.validate(request, context, taken);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const before = await this.getDefinition(principal, rid);

        await this.repository.replace(principal, rid, request);

        // Former endpoints may need lookup indexes removed.
        const objectTypeRids = new Set(LinkType.getObjectTypeRids(request));

        for (const objectTypeRid of LinkType.getObjectTypeRids(before))
            objectTypeRids.add(objectTypeRid);

        await this.publishChange(objectTypeRids);

        return this.get(principal, rid);
    }



    @Transactional()
    public async getAll(principal: Principal): Promise<LinkType[]> {
        return this.repository.getAll(principal);
    }



    // The ones with any of these object types on either end, or storing the link.
    @Transactional()
    public async getAllByObjectTypes(principal: Principal, objectTypeRids: ObjectType.Rid[]): Promise<LinkType[]> {
        return this.repository.getAllByObjectTypes(principal, objectTypeRids);
    }



    @Transactional()
    public async list(principal: Principal, request: Partial<API.List.Request> = {}): Promise<API.List.Response> {

        const parsed = API.List.Request.parse(request);

        if (parsed.match?.type === 'endpoint')
            await this.gatekeeper.assertAll(principal, 'read', parsed.match.objectTypeRids);

        const page = await this.repository.list(principal, parsed);

        if (!parsed.includeObjectTypeMetas)
            return page;

        const objectTypeRids = new Set<ObjectType.Rid>();

        for (const { sides } of page.items) {
            objectTypeRids.add(sides.from.objectTypeRid);
            objectTypeRids.add(sides.to.objectTypeRid);
        }

        const { objectTypes } = await this.objectTypes.getMetas(principal, objectTypeRids);

        return {
            ...page,
            objectTypes,
        };
    }



    // Indexing needs every key property, regardless of who can read the link type.
    @Transactional()
    public async getKeyProperties(
        principal:     Principal.Service,
        objectTypeRid: ObjectType.Rid,
    ): Promise<Property.ApiName[]> {

        const foreignKeys = await this.repository.getForeignKeys(principal, [objectTypeRid]);
        const keys        = new Set(foreignKeys.map(key => key.property));

        return [...keys];
    }



    @Transactional()
    public async getForeignKeys(
        principal: Principal,
        holders:   Record<ObjectType.Rid, ObjectType>,
    ): Promise<LinkType.ForeignKey[]> {

        const objectTypeRids = Object.keys(holders);

        if (!objectTypeRids.length)
            return [];

        const keys = await this.repository.getForeignKeys(principal, objectTypeRids);

        const targetRids = new Set(keys.map(key => key.targetRid));
        const targets    = await this.objectTypes.getMany(principal, [...targetRids]);

        return keys.filter(({ holderRid, property, targetRid }) => {
            const target  = targets[targetRid];
            const keyType = target?.properties[target.primaryKey]?.type;

            return Validation.LinkType.getKeyHealth(holders[holderRid].properties[property], keyType) === 'ok';
        });
    }



    @Transactional()
    public async getContext(
        principal:  Principal,
        definition: LinkTypeDefinition,
    ): Promise<Validation.LinkType.Context> {
        const objectTypeRids = LinkType.getObjectTypeRids(definition);
        const objectTypes    = await this.objectTypes.getMany(principal, objectTypeRids);

        let joinDatasetSchema: Validation.LinkType.Context['joinDatasetSchema'] = null;

        if (definition.backing.kind === 'dataset') {
            const schemas = await this.datasets.getSchemas(principal, [definition.backing.datasetRid]);

            joinDatasetSchema = schemas[definition.backing.datasetRid];
        }

        return {
            objectTypes,
            joinDatasetSchema,
        };
    }



    private async getDefinition(principal: Principal, rid: LinkType.Rid): Promise<LinkType> {

        const linkType = await this.repository.get(principal, rid);

        if (!linkType)
            throw new NotFoundException('Not found');

        return linkType;
    }



    private async publishChange(objectTypeRids: Iterable<ObjectType.Rid>): Promise<void> {
        await this.changedEvent.publish([{
            eventId: Foundations.uuidv7(),
            payload: { objectTypeRids: [...objectTypeRids] },
        }]);
    }



    @Purges('link-type')
    @Transactional()
    private async purge(rid: LinkType.Rid): Promise<void> {
        await this.library.lineage.removeAll(ONTOLOGY, rid);

        const objectTypeRids = await this.repository.delete(ONTOLOGY, rid);

        await this.publishChange(objectTypeRids);
    }
}
