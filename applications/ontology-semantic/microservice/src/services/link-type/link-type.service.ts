import { BadRequestException, forwardRef, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { DatasetService } from '@quarry/datasets-microservice';
import { HolocronService } from '@quarry/holocron-microservice';
import { ObjectTypeService } from '../object-type/object-type.service';
import { LinkTypeRepository, type LinkTypeDefinition } from './link-type.repository';

import API        = Ontology.API.LinkType;
import LinkType   = Ontology.LinkType;
import ObjectType = Ontology.ObjectType;
import Property   = Ontology.Property;
import Validation = Ontology.Validation;

const LINK_NAMES = Principal.SELF('ontology.link-names');
const ONTOLOGY   = Principal.SELF('ontology.link-type');

/**
 * Link types (docs/design/ontology.md §5): created in the default ontology, checked when saved against
 * the object types they name and their join dataset's schema, and read with what backs them checked again.
 */
@Injectable()
export class LinkTypeService {

    public constructor(
        private readonly gatekeeper:  GatekeeperService,
        private readonly library:     LibraryService,
        private readonly repository:  LinkTypeRepository,
        @Inject(forwardRef(() => ObjectTypeService))
        private readonly objectTypes: ObjectTypeService,
        private readonly datasets:    DatasetService,
        @Inject(forwardRef(() => HolocronService))
        private readonly holocron:    HolocronService,
    ) {}



    // Needs write on the parent folder (RLS, on the library row), and read on both object types and on what
    // backs it. With no name, it's named after its object types: `Operative ↔ Equipment`.
    public async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {
        if (request.backing.kind === 'dataset')
            await this.gatekeeper.assert(principal, 'read', request.backing.datasetRid);

        const context = await this.getContext(principal, request);

        for (const objectTypeRid of LinkType.getObjectTypeRids(request))
            if (!context.objectTypes[objectTypeRid])
                throw new NotFoundException(`Object type ${objectTypeRid} not found`);

        const sideObjectTypes = [request.sides.a.objectTypeRid, request.sides.b.objectTypeRid];
        const taken           = await this.repository.getTakenApiNames(LINK_NAMES, sideObjectTypes, null);
        const problems = Validation.LinkType.validate(request, context, taken);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const a = context.objectTypes[request.sides.a.objectTypeRid];
        const b = context.objectTypes[request.sides.b.objectTypeRid];

        const linkType = await this.repository.create(principal, {
            ...request,
            rid:         LinkType.createRid(),
            name:        request.name ?? `${a.name} ↔ ${b.name}`,
            ontologyRid: Ontology.DEFAULT_RID,
        });

        // Its keys indexed in its object types' live generations.
        await this.holocron.objectType.syncLookupIndexes(LinkType.getObjectTypeRids(linkType));

        return {
            linkType,
            mappingHealth: Validation.LinkType.getMappingHealth(linkType, context),
        };
    }



    // The link type, and what backs it checked against its object types and join dataset now.
    public async get(principal: Principal, rid: LinkType.Rid): Promise<API.Get.Response> {
        const linkType = await this.repository.get(principal, rid);

        if (!linkType)
            throw new NotFoundException('Not found');

        const context = await this.getContext(principal, linkType);

        return {
            linkType,
            mappingHealth: Validation.LinkType.getMappingHealth(linkType, context),
        };
    }



    // Needs write on it — asserted first, as for object types — and read on everything its new definition names.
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

        const sideObjectTypes = [request.sides.a.objectTypeRid, request.sides.b.objectTypeRid];
        const taken           = await this.repository.getTakenApiNames(LINK_NAMES, sideObjectTypes, rid);
        const problems = Validation.LinkType.validate(request, context, taken);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const before = (await this.repository.get(principal, rid))!;

        await this.repository.replace(principal, rid, request);

        // Its keys indexed where it names them now, and no longer where it named them before.
        const objectTypeRids = new Set(LinkType.getObjectTypeRids(request));

        objectTypeRids.add(before.sides.a.objectTypeRid);
        objectTypeRids.add(before.sides.b.objectTypeRid);

        if (before.backing.kind === 'object')
            objectTypeRids.add(before.backing.objectTypeRid);

        await this.holocron.objectType.syncLookupIndexes(objectTypeRids);

        return this.get(principal, rid);
    }



    // Every live link type the principal can read, by name.
    public async list(principal: Principal): Promise<API.List.Response> {

        const linkTypes = await this.repository.list(principal);

        return { linkTypes };
    }



    // From either side, those the principal can read. The object type must be one: 404 otherwise.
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



    // What a definition is checked against: the object types it names that the principal can read, and its join
    // dataset's schema.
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

        return { objectTypes, joinDatasetSchema };
    }



    // Its lineage, its row, then its object types' lookup indexes without its keys: they stopped counting once it was
    // trashed (listUsing reads live link types only). Its lineage is Library's, apart from Ontology's transaction. A rerun
    // finds no row, so nothing to sync.
    @Purges('link-type')
    private async purge(rid: LinkType.Rid): Promise<void> {
        await this.library.lineage.removeAll(ONTOLOGY, rid);

        const objectTypeRids = await this.repository.delete(ONTOLOGY, rid);

        await this.holocron.objectType.syncLookupIndexes(objectTypeRids);
    }
}
