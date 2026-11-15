import { z } from 'zod';
import { Foundations, LineageExplorer } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';
import type { Table } from '@quarry/platform-kernel/db/table';
import type { IdentityDB } from '@quarry/platform-kernel/services/Identity/identity.db';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

/** The `lineage_explorer` schema: saved explorations. */
export namespace LineageExplorerDB {

    export namespace Exploration {
        export const Row = z.object({
            rid:       LineageExplorer.Exploration.Rid,
            type:      z.literal('lineage-exploration'),
            branch:    Foundations.Branch,
            nodes:     LineageExplorer.Exploration.Schema.shape.nodes,
            legend:    LineageExplorer.Exploration.Schema.shape.legend,
            edge_type: LineageExplorer.Exploration.Schema.shape.edgeType,
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row, resource: LibraryDB.Resource.Row) => LineageExplorer.Exploration.Schema.parse({
            ...LibraryDB.Resource.toBase(resource),
            branch:   row.branch,
            nodes:    row.nodes,
            legend:   row.legend,
            edgeType: row.edge_type,
        });

        export const toMeta = (row: Pick<Row, 'branch'>, resource: LibraryDB.Resource.Row) => LineageExplorer.Exploration.Meta.Schema.parse({
            ...LibraryDB.Resource.toBase(resource),
            branch: row.branch,
        });
    }

    export interface Tables {
        'lineage_explorer.exploration': Table<typeof Exploration.Row, 'type' | 'nodes' | 'legend' | 'edge_type'>;
    }

    export const database = defineDatabase<Tables & LibraryDB.ReadTables & IdentityDB.ReadTables>({ user: 'lineage_explorer_user', service: 'lineage_explorer_service' });
}
