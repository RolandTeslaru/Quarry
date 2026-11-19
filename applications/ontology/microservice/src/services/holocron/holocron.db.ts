import { z } from 'zod';
import { Dataset, Identity, Ontology } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';
import type { Table } from '@quarry/platform-kernel/db/table';


// The `holocron` schema, in the main database: what Holocron keeps beside its indexes. Its index servers hold the
// indexes and nothing else.
export namespace HolocronDB {

    // ─── Edit ───────────────────────────────────────────────────────────────
    export namespace Edit {

        export const Row = z.object({
            rid:             Ontology.Edit.Rid,
            sequence:        Ontology.Edit.Sequence,
            action_type_rid: Ontology.ActionType.Rid,
            object_type_rid: Ontology.ObjectType.Rid,
            primary_key:     Ontology.Object.PK,
            kind:            Ontology.Edit.Kind,
            properties:      z.record(Ontology.Property.ApiName, Ontology.Property.Value),
            created_by:      Identity.User.Rid,
            created_at:      z.date(),
        });
        export type Row = z.infer<typeof Row>;



        export function toDomain(row: Row): Ontology.Edit {

            return Ontology.Edit.Schema.parse({
                rid:           row.rid,
                sequence:      row.sequence,
                actionTypeRid: row.action_type_rid,
                objectTypeRid: row.object_type_rid,
                primaryKey:    row.primary_key,
                kind:          row.kind,
                properties:    row.properties,
                createdBy:     row.created_by,
                createdAt:     row.created_at,
            });
        }
    }



    // ─── Edit counter ───────────────────────────────────────────────────────
    // Each object type's last place in its queue.
    export namespace EditCounter {

        export const Row = z.object({
            object_type_rid: Ontology.ObjectType.Rid,
            last_sequence:   Ontology.Edit.Sequence,
        });
        export type Row = z.infer<typeof Row>;
    }



    // ─── Pipeline ───────────────────────────────────────────────────────────
    export namespace Pipeline {

        export const Row = z.object({
            object_type_rid:    Ontology.ObjectType.Rid,
            latest_version:     Ontology.Holocron.Pipeline.Version,
            merged_dataset_rid: Dataset.Rid,
            live_version:       Ontology.Holocron.Pipeline.Version.nullable(),
            status:             Ontology.Holocron.Pipeline.Status,
            build_rid:          Ontology.Holocron.Pipeline.Schema.shape.buildRid,
            indexed_at:         z.date().nullable(),
            error:              z.string().nullable(),
        });
        export type Row = z.infer<typeof Row>;



        export function toDomain(row: Row): Ontology.Holocron.Pipeline {

            return Ontology.Holocron.Pipeline.Schema.parse({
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
        'holocron.edit_queue':   Table<typeof Edit.Row, 'created_at'>;
        'holocron.edit_counter': Table<typeof EditCounter.Row>;
        'holocron.pipeline':     Table<typeof Pipeline.Row, 'live_version' | 'build_rid' | 'indexed_at' | 'error'>;
    }

    export const database = defineDatabase<Tables>({ user: 'holocron_user', service: 'holocron_service' });
}
