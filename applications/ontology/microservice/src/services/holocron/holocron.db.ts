import { z } from 'zod';
import { Dataset, Forge, Foundations, Holocron, Identity, Ontology } from '@quarry/shared/domain';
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



    // ─── Generation ─────────────────────────────────────────────────────────
    export namespace Generation {

        export const Row = z.object({
            resource_rid:       z.union([Ontology.ObjectType.Rid, Ontology.LinkType.Rid]),
            branch:             Foundations.Branch,
            generation:         z.number().int().positive(),
            status:             Holocron.Generation.Status,
            lease:              Holocron.Generation.Lease.nullable(),
            job_rid:            Forge.Job.Rid,
            source_dataset_rid: Dataset.Rid.nullable(),
            source_sequence:    Dataset.Sequence.nullable(),
            opened_at:          z.date(),
            committed_at:       z.date().nullable(),
            ended_at:           z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;



        export function toDomain(row: Row): Holocron.Generation {

            let source: Holocron.Generation['source'] = null;

            if (row.source_dataset_rid && row.source_sequence)
                source = {
                    datasetRid: row.source_dataset_rid,
                    sequence:   row.source_sequence,
                };

            return Holocron.Generation.Schema.parse({
                resourceRid: row.resource_rid,
                branch:      row.branch,
                generation:  row.generation,
                status:      row.status,
                lease:       row.lease,
                jobRid:      row.job_rid,
                source,
                openedAt:    row.opened_at,
                committedAt: row.committed_at,
                endedAt:     row.ended_at,
            });
        }
    }



    export interface Tables {
        'holocron.edit_queue':   Table<typeof Edit.Row, 'created_at'>;
        'holocron.edit_counter': Table<typeof EditCounter.Row>;
        'holocron.pipeline':     Table<typeof Pipeline.Row, 'live_version' | 'build_rid' | 'indexed_at' | 'error'>;
        'holocron.generation':   Table<typeof Generation.Row, 'lease' | 'source_dataset_rid' | 'source_sequence' | 'opened_at' | 'committed_at' | 'ended_at'>;
    }

    export const database = defineDatabase<Tables>({ user: 'holocron_user', service: 'holocron_service' });
}
