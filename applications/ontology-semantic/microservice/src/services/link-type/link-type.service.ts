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



    // Needs write on the parent folder (RLS, on the library row), and read on both object types and on what
    // backs it. With no name, it's named after its object types: `Operative ↔ Equipment`.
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
    public async search(principal: Principal, request: API.Search.Request): Promise<API.Search.Response> {

        const { offset, limit } = request;

        const rows      = await this.repository.search(principal, request);
        const linkTypes = rows.slice(0, limit);
        const hasMore   = rows.length > limit;

        return {
            linkTypes,
            nextOffset: hasMore ? offset + linkTypes.length : null,
        };
    }



    // Every live link type the principal can read, by name.
    @Transactional()
    public async list(principal: Principal): Promise<API.List.Response> {

        const linkTypes = await this.repository.list(principal);

        return { linkTypes };
    }



    // From either side, those the principal can read. The object type must be one: 404 otherwise.
    @Transactional()
    public async listForObjectType(
        principal:     Principal,
        objectTypeRid: ObjectType.Rid,
    ): Promise<Ontology.API.ObjectType.ListLinkTypes.Response> {

        await this.objectTypes.get(principal, objectTypeRid);

        const linkTypes = await this.repository.listForObjectType(principal, objectTypeRid);

        return { linkTypes };
    }



    // The keys this object type's objects hold for its link types: a foreign key on its side, or an intermediary's two.
    // As the system sees them, whoever's link types they are: what its index keeps Postgres indexes on.
    @Transactional()
    public async getKeyProperties(
        principal:     Principal.Service,
        objectTypeRid: ObjectType.Rid,
    ): Promise<Property.ApiName[]> {

        const linkTypes = await this.repository.listUsing(principal, objectTypeRid);
        const keys      = new Set<Property.ApiName>();

        for (const linkType of linkTypes)
            for (const property of LinkType.getKeyProperties(linkType, objectTypeRid))
                keys.add(property);

        return [...keys];
    }



    @Transactional()
    public async getForeignKeys(
        principal: Principal,
        holders:   Record<ObjectType.Rid, ObjectType>,
    ): Promise<LinkType.ForeignKey[]> {

        const links = await this.repository.listUsingMany(principal, Foundations.getKeys(holders));
        const keys  = links
            .flatMap(LinkType.getForeignKeys)
            .filter(key => holders[key.holderRid]);

        const targetRids = new Set(keys.map(key => key.targetRid));
        const targets    = await this.objectTypes.getMany(principal, [...targetRids]);

        return keys.filter(({ holderRid, property, targetRid }) => {
            const target  = targets[targetRid];
            const keyType = target?.properties[target.primaryKey]?.type;

            return Validation.LinkType.getKeyHealth(holders[holderRid].properties[property], keyType) === 'ok';
        });
    }



    // What a definition is checked against: the object types it names that the principal can read, and its join
    // dataset's schema.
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
