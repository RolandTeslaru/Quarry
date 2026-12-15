import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type Dataset, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { OntologyDB } from '../../ontology-semantic.db';

/** What an object type's definition is: what creating sets and replacing changes. */
export type ObjectTypeDefinition = Ontology.API.ObjectType.Replace.Request;

/** ontology.object_type (and its library row). */
@Injectable()
export class ObjectTypeRepository extends Repository<OntologyDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly library:  LibraryService,
    ) {
        super();
    }



    /** Library row (via @EnsureResource), object type row, and its lineage — backing dataset → object type — in one transaction. */
    @Transactional()
    @Repository.Operation()
    @EnsureResource('object-type')
    public async create(principal: Principal, values: ObjectTypeDefinition & {
        rid:         Ontology.ObjectType.Rid;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid;
        ontologyRid: Ontology.Rid;
    }): Promise<Ontology.ObjectType> {
        const row = await this.trx
            .insertInto('ontology.object_type')
            .values({
                rid:                 values.rid,
                ontology_rid:        values.ontologyRid,
                api_name:            values.apiName,
                plural_display_name: values.pluralDisplayName,
                ui:                  json(values.ui),
                backing_dataset_rid: values.backingDatasetRid,
                primary_key:         values.primaryKey,
                title_property:      values.titleProperty,
                properties:          json(OntologyDB.ObjectType.toPropertyRows(values.properties)),
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        await this.library.lineage.replace(principal, values.rid, Foundations.MAIN_BRANCH, [         // joins this transaction
            { upstreamRid: values.backingDatasetRid, downstreamRid: values.rid },
        ]);

        return OntologyDB.ObjectType.toDomain(row, this.resource);
    }



    /** Replaces its definition and redeclares its lineage, in one transaction: the object type as it is now. */
    @Transactional()
    @Repository.Operation()
    public async replace(principal: Principal, rid: Ontology.ObjectType.Rid, definition: ObjectTypeDefinition): Promise<Ontology.ObjectType> {
        requireAffected(await this.trx
            .updateTable('ontology.object_type')
            .set({
                api_name:            definition.apiName,
                plural_display_name: definition.pluralDisplayName,
                ui:                  json(definition.ui),
                backing_dataset_rid: definition.backingDatasetRid,
                primary_key:         definition.primaryKey,
                title_property:      definition.titleProperty,
                properties:          json(OntologyDB.ObjectType.toPropertyRows(definition.properties)),
            })
            .where('rid', '=', rid)
            .executeTakeFirst());

        await this.library.lineage.replace(principal, rid, Foundations.MAIN_BRANCH, [                 // joins this transaction
            { upstreamRid: definition.backingDatasetRid, downstreamRid: rid },
        ]);

        // Read back in this transaction, joined with its library row: the update just matched it.
        const objectTypes = await this.getMany(principal, [rid]);

        return objectTypes[rid];
    }



    /** Its rows gone, for a creation undone: the object type, then its library row, its lineage and grants with it. */
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, rid: Ontology.ObjectType.Rid): Promise<void> {
        await this.trx
            .deleteFrom('ontology.object_type')
            .where('rid', '=', rid)
            .execute();

        await this.trx
            .deleteFrom('library.resource')
            .where('rid', '=', rid)
            .execute();
    }



    /** The live object types backed by this dataset that the principal can read (RLS). */
    @Transactional()
    @Repository.Operation()
    public async listByBackingDataset(principal: Principal, datasetRid: Dataset.Rid): Promise<Ontology.ObjectType[]> {
        const rows = await this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select([
                'o.ontology_rid', 'o.api_name', 'o.plural_display_name', 'o.ui', 'o.backing_dataset_rid',
                'o.primary_key', 'o.title_property', 'o.properties',
            ])
            .where('o.backing_dataset_rid', '=', datasetRid)
            .where(isLive('r.rid'))
            .execute();

        return rows.map(OntologyDB.ObjectType.fromJoined);
    }



    /** Every live object type the principal can read (RLS), by name. */
    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal): Promise<Ontology.ObjectType[]> {
        const rows = await this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select([
                'o.ontology_rid', 'o.api_name', 'o.plural_display_name', 'o.ui', 'o.backing_dataset_rid',
                'o.primary_key', 'o.title_property', 'o.properties',
            ])
            .where(isLive('r.rid'))
            .orderBy(eb => eb.fn('lower', ['r.name']))
            .execute();

        const objectTypes: Ontology.ObjectType[] = [];

        for (const row of rows)
            objectTypes.push(OntologyDB.ObjectType.fromJoined(row));

        return objectTypes;
    }



    // A page of the live object types the principal can read, by name, plus one to tell whether another follows.
    @Transactional()
    @Repository.Operation()
    public async listMeta(principal: Principal, { query, offset, limit }: Ontology.API.ObjectType.Meta.List.Query): Promise<Ontology.ObjectType.Meta[]> {
        const pattern = `%${escapeLike(query)}%`;

        const rows = await this.selectMetas()
            .where(eb => eb.or([
                eb('r.name', 'ilike', pattern),
                // A pattern isn't an API name: the column read as plain text, the SQL unchanged.
                eb(eb.ref('o.api_name').$castTo<string>(), 'ilike', pattern),
            ]))
            .orderBy(eb => eb.fn('lower', ['r.name']))
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        return rows.map(OntologyDB.ObjectType.fromMetaJoined);
    }



    // These object types as meta: one the principal can't read is left out.
    @Transactional()
    @Repository.Operation()
    public async getMetas(principal: Principal, rids: Ontology.ObjectType.Rid[]): Promise<Ontology.ObjectType.Meta[]> {
        if (rids.length === 0)
            return [];

        const rows = await this.selectMetas()
            .where('o.rid', 'in', rids)
            .execute();

        return rows.map(OntologyDB.ObjectType.fromMetaJoined);
    }



    // Live object types joined with their library rows, their properties counted rather than read.
    private selectMetas() {
        return this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select([
                'o.ontology_rid', 'o.api_name', 'o.plural_display_name', 'o.ui', 'o.backing_dataset_rid',
                'o.primary_key', 'o.title_property',
            ])
            .select(eb => eb.fn<number>('jsonb_array_length', ['o.properties']).as('property_count'))
            .where(isLive('r.rid'));
    }



    /** Null if the principal can't read it. A trashed one — or one in something trashed — is @Repository.Operation's 404. */
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Ontology.ObjectType.Rid): Promise<Ontology.ObjectType | null> {
        const objectTypes = await this.getMany(principal, [rid]);

        return objectTypes[rid] ?? null;
    }



    /** These live object types, by RID; one that isn't there, or that the principal can't read, is left out. */
    @Transactional()
    @Repository.Operation()
    public async getMany(principal: Principal, rids: Ontology.ObjectType.Rid[]): Promise<Record<Ontology.ObjectType.Rid, Ontology.ObjectType>> {
        const objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType> = {};

        if (rids.length === 0)
            return objectTypes;

        const rows = await this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select([
                'o.ontology_rid', 'o.api_name', 'o.plural_display_name', 'o.ui', 'o.backing_dataset_rid',
                'o.primary_key', 'o.title_property', 'o.properties',
            ])
            .where('o.rid', 'in', rids)
            .where(isLive('r.rid'))
            .execute();

        for (const row of rows) {
            const objectType = OntologyDB.ObjectType.fromJoined(row);

            objectTypes[objectType.rid] = objectType;
        }

        return objectTypes;
    }
}

// A LIKE pattern matching the text itself: its wildcards and the escape character, escaped.
function escapeLike(text: string): string {
    return text.replace(/[\\%_]/g, character => `\\${character}`);
}
