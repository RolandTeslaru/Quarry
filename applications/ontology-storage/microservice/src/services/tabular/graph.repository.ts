import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import type { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import type { OntologyStorageService } from '../../ontology-storage.service';
import { TabularDatabase } from './tabular.database';
import { TabularDB } from './tabular.db';

// pgGraph serializes catalog changes and builds across the database.
const maintenance = sql`select pg_advisory_xact_lock(hashtext('ontology-storage.pggraph'))`;

@Injectable()
export class GraphRepository extends Repository<TabularDB.Tables> {

    protected override readonly connectionName = TabularDatabase.connectionName;



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation()
    public async register(
        principal: Principal,
        graph:     ReturnType<typeof getProjection>,
    ): Promise<boolean> {

        const { name, nodes, edges } = graph;

        // Loading inside a read-only snapshot would discard the mapping on every commit.
        const { rows } = await sql<{ ready: boolean }>`
            select ready, case when ready then (select loaded from graph.load_graph(p.name)) end
            from objects.graph_projection p where p.name = ${name}
        `.execute(this.trx);

        if (rows.length)
            return rows[0].ready;

        await maintenance.execute(this.trx);

        const sources = nodes.map(node => node.table_name);
        const insert  = await sql`
            insert into objects.graph_projection (name, sources) values (${name}, ${sources})
            on conflict do nothing returning name
        `.execute(this.trx);

        if (!insert.rows.length)
            return false;

        await sql`select graph.create_graph(${name}, graph_kind := 'global')`.execute(this.trx);

        const schema = TabularDB.OBJECTS_SCHEMA;

        await sql`
            select graph.add_table_to_graph(
                ${name}, format('%I.%I', ${schema}::text, n.table_name)::regclass, n.pk, n.properties
            )
            from jsonb_to_recordset(${JSON.stringify(nodes)}::jsonb)
                as n(table_name text, pk text, properties text[])
        `.execute(this.trx);

        await sql`
            select graph.add_edge_to_graph(
                ${name}, format('%I.%I', ${schema}::text, e.source)::regclass, e.property,
                format('%I.%I', ${schema}::text, e.target)::regclass, e.pk, e.label, false
            )
            from jsonb_to_recordset(${JSON.stringify(edges)}::jsonb)
                as e(source text, property text, target text, pk text, label text)
        `.execute(this.trx);

        return false;
    }



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation()
    public async build(principal: Principal, name: string): Promise<void> {

        await maintenance.execute(this.trx);

        const { rows } = await sql`
            update objects.graph_projection set ready = true where name = ${name} and not ready returning name
        `.execute(this.trx);

        if (rows.length)
            await sql`select * from graph.build_graph(${name}, true)`.execute(this.trx);
    }
}



export function getProjection(
    live:     Ontology.Generation.Live[],
    mappings: OntologyStorageService.Mapping[],
) {

    const labels: Record<Ontology.ObjectType.Rid, string> = {};

    const nodes = live.map(({ objectType, generation }) => {
        const table = TabularDB.getTableName(objectType.rid, generation);

        labels[objectType.rid] = table;

        return {
            table_name: table,
            pk:         objectType.primaryKey,
            properties: Object.keys(objectType.properties).sort(),
        };
    });

    const edges = mappings.map(mapping => ({
        source:   labels[mapping.source],
        property: mapping.property,
        target:   labels[mapping.target],
        pk:       mapping.pk,
        label:    mapping.label,
    }));

    nodes.sort((a, b) => a.table_name.localeCompare(b.table_name));
    edges.sort((a, b) => a.label.localeCompare(b.label));

    const identity = createHash('sha256').update(JSON.stringify([nodes, edges])).digest('hex');
    const name     = `wf_${identity.slice(0, 40)}`;

    return {
        name,
        labels,
        nodes,
        edges,
    };
}
