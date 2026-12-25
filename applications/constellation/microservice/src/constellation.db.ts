import { z } from 'zod';
import { Constellation } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

export namespace ConstellationDB {

    export const Row = Constellation.Schema.pick({
        rid:      true,
        type:     true,
        nodes:    true,
        links:    true,
        searches: true,
    }).extend({
        edge_type: Constellation.Schema.shape.edgeType,
    });
    export type Row = z.infer<typeof Row>;

    export const toMeta = (resource: LibraryDB.Resource.Row): Constellation.Meta =>
        Constellation.Meta.Schema.parse(LibraryDB.Resource.toBase(resource));

    export const toDomain = (resource: LibraryDB.Resource.Row, graph: Omit<Row, 'rid' | 'type'>): Constellation =>
        Constellation.Schema.parse({
            ...LibraryDB.Resource.toBase(resource),
            nodes:    graph.nodes,
            links:    graph.links,
            searches: graph.searches,
            edgeType: graph.edge_type,
        });

    export interface Tables extends LibraryDB.ReadTables {
        'constellation.constellation': Table<typeof Row, 'type' | 'nodes' | 'links' | 'searches' | 'edge_type'>;
    }
}
