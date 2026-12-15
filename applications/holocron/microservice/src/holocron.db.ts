import { z } from 'zod';
import { Dataset, Holocron, Ontology } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';


export namespace HolocronDB {

    export namespace Pipeline {

        export const Row = z.object({
            object_type_rid:    Ontology.ObjectType.Rid,
            latest_version:     Holocron.Pipeline.Version,
            merged_dataset_rid: Dataset.Rid,
            live_version:       Holocron.Pipeline.Version.nullable(),
            status:             Holocron.Pipeline.Status,
            build_rid:          Holocron.Pipeline.Schema.shape.buildRid,
            indexed_at:         z.date().nullable(),
            error:              z.string().nullable(),
        });
        export type Row = z.infer<typeof Row>;



        export function toDomain(row: Row): Holocron.Pipeline {

            return Holocron.Pipeline.Schema.parse({
                objectTypeRid:    row.object_type_rid,
                latestVersion:    row.latest_version,
                mergedDatasetRid: row.merged_dataset_rid,
                liveVersion:      row.live_version,
                status:           row.status,
                buildRid:         row.build_rid,
                indexedAt:        row.indexed_at,
                error:            row.error,
            });
        }
    }



    export interface Tables {
        'holocron.pipeline': Table<typeof Pipeline.Row, 'live_version' | 'build_rid' | 'indexed_at' | 'error'>;
    }
}
