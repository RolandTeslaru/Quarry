import { BadRequestException, Injectable, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogService } from '@quarry/catalog-microservice';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { HolocronService } from '../holocron/holocron.service';
import { ObjectTypeService } from '../object-type/object-type.service';
import { LinkTypeRepository, type LinkTypeDefinition } from './link-type.repository';

import API = Ontology.API.LinkType;

/**
 * Link types (docs/design/ontology.md §5): created in the default ontology, checked when saved against
 * the object types they name and their join dataset's schema, and read with what backs them checked again.
 */
@Injectable()
export class LinkTypeService {

    constructor(
        private readonly gatekeeper:  GatekeeperService,
        private readonly repository:  LinkTypeRepository,
        @Inject(forwardRef(() => ObjectTypeService))
        private readonly objectTypes: ObjectTypeService,
        private readonly catalog:     CatalogService,
        @Inject(forwardRef(() => HolocronService))
        private readonly holocron:    HolocronService,
    ) {}

    /**
     * Needs write on the parent folder (RLS, on the library row), and read on both object types and on what
     * backs it. With no name, it's named after its object types: `Operative ↔ Equipment`.
     */
    async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {
        if (request.backing.kind === 'dataset')
            await this.gatekeeper.assert(principal, 'read', request.backing.datasetRid);

        const context = await this.getContext(principal, request);

        for (const objectTypeRid of Ontology.LinkType.getObjectTypeRids(request))
            if (!context.objectTypes[objectTypeRid])
                throw new NotFoundException(`Object type ${objectTypeRid} not found`);

        const taken = await this.repository.getTakenApiNames(Principal.SELF('ontology.link-names'), [request.sides.a.objectTypeRid, request.sides.b.objectTypeRid], null);
        const problems = Ontology.Validation.LinkType.validate(request, context, taken);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const a = context.objectTypes[request.sides.a.objectTypeRid];
        const b = context.objectTypes[request.sides.b.objectTypeRid];

        const linkType = await this.repository.create(principal, {
            ...request,
            rid:         Ontology.LinkType.createRid(),
            name:        request.name ?? `${a.name} ↔ ${b.name}`,
            ontologyRid: Ontology.DEFAULT_RID,
        });

        // Its keys indexed in its object types' live generations.
        await this.holocron.objectType.syncLookupIndexes(Ontology.LinkType.getObjectTypeRids(linkType));

        return { linkType, mappingHealth: Ontology.Validation.LinkType.getMappingHealth(linkType, context) };
    }

    /** The link type, and what backs it checked against its object types and join dataset now. */
    async get(principal: Principal, rid: Ontology.LinkType.Rid): Promise<API.Get.Response> {
        const linkType = await this.repository.get(principal, rid);

        if (!linkType)
            throw new NotFoundException('Not found');

        const context = await this.getContext(principal, linkType);

        return { linkType, mappingHealth: Ontology.Validation.LinkType.getMappingHealth(linkType, context) };
    }

    /** Needs write on it — asserted first, as for object types — and read on everything its new definition names. */
    async replace(principal: Principal, rid: Ontology.LinkType.Rid, request: API.Replace.Request): Promise<API.Replace.Response> {
        await this.gatekeeper.assert(principal, 'write', rid);

        if (request.backing.kind === 'dataset')
            await this.gatekeeper.assert(principal, 'read', request.backing.datasetRid);

        const context = await this.getContext(principal, request);

        for (const objectTypeRid of Ontology.LinkType.getObjectTypeRids(request))
            if (!context.objectTypes[objectTypeRid])
                throw new NotFoundException(`Object type ${objectTypeRid} not found`);

        const taken = await this.repository.getTakenApiNames(Principal.SELF('ontology.link-names'), [request.sides.a.objectTypeRid, request.sides.b.objectTypeRid], rid);
        const problems = Ontology.Validation.LinkType.validate(request, context, taken);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const before = (await this.repository.get(principal, rid))!;

        await this.repository.replace(principal, rid, request);

        // Its keys indexed where it names them now, and no longer where it named them before.
        const objectTypeRids = new Set(Ontology.LinkType.getObjectTypeRids(request));

        objectTypeRids.add(before.sides.a.objectTypeRid);
        objectTypeRids.add(before.sides.b.objectTypeRid);

        if (before.backing.kind === 'object')
            objectTypeRids.add(before.backing.objectTypeRid);

        await this.holocron.objectType.syncLookupIndexes(objectTypeRids);

        return this.get(principal, rid);
    }

    // Every live link type the principal can read, by name.
    async list(principal: Principal): Promise<API.List.Response> {

        const linkTypes = await this.repository.list(principal);

        return { linkTypes };
    }

    // The object type's link types, from either side, that the principal can read. The object type must be one: 404 otherwise.
    async listForObjectType(principal: Principal, objectTypeRid: Ontology.ObjectType.Rid): Promise<Ontology.API.ObjectType.ListLinkTypes.Response> {

        await this.objectTypes.get(principal, objectTypeRid);

        const linkTypes = await this.repository.listForObjectType(principal, objectTypeRid);

        return { linkTypes };
    }

    // The keys this object type's objects hold for its link types: a foreign key on its side, or an intermediary's two.
    // As the system sees them, whoever's link types they are: what its index keeps Postgres indexes on.
    async getKeyProperties(principal: Principal.Service, objectTypeRid: Ontology.ObjectType.Rid): Promise<Ontology.Property.ApiName[]> {

        const linkTypes = await this.repository.listUsing(principal, objectTypeRid);
        const keys      = new Set<Ontology.Property.ApiName>();

        for (const linkType of linkTypes)
            for (const property of Ontology.LinkType.getKeyProperties(linkType, objectTypeRid))
                keys.add(property);

        return [...keys];
    }

    /** What a definition is checked against: the object types it names that the principal can read, and its join dataset's schema. */
    async getContext(principal: Principal, definition: LinkTypeDefinition): Promise<Ontology.Validation.LinkType.Context> {
        const objectTypes = await this.objectTypes.getMany(principal, Ontology.LinkType.getObjectTypeRids(definition));
        let joinDatasetSchema: Ontology.Validation.LinkType.Context['joinDatasetSchema'] = null;

        if (definition.backing.kind === 'dataset') {
            const schemas = await this.catalog.datasets.getSchemas(principal, [definition.backing.datasetRid]);

            joinDatasetSchema = schemas[definition.backing.datasetRid];
        }

        return { objectTypes, joinDatasetSchema };
    }
}
