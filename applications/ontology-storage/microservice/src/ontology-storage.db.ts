import { z } from 'zod';
import { Dataset, Forge, Foundations, Identity, Ontology } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';

export namespace OntologyStorageDB {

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



    export namespace EditCounter {

        export const Row = z.object({
            object_type_rid: Ontology.ObjectType.Rid,
            last_sequence:   Ontology.Edit.Sequence,
        });
        export type Row = z.infer<typeof Row>;
    }



    export namespace Generation {

        export const Row = z.object({
            resource_rid:       z.union([Ontology.ObjectType.Rid, Ontology.LinkType.Rid]),
            branch:             Foundations.Branch,
            generation:         z.number().int().positive(),
            status:             Ontology.Generation.Status,
            lease:              Ontology.Generation.Lease.nullable(),
            job_rid:            Forge.Job.Rid,
            source_dataset_rid: Dataset.Rid.nullable(),
            source_sequence:    Dataset.Sequence.nullable(),
            opened_at:          z.date(),
            committed_at:       z.date().nullable(),
            ended_at:           z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;



        export function toDomain(row: Row): Ontology.Generation {

            let source: Ontology.Generation['source'] = null;

            if (row.source_dataset_rid && row.source_sequence)
                source = {
                    datasetRid: row.source_dataset_rid,
                    sequence:   row.source_sequence,
                };

            return Ontology.Generation.Schema.parse({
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
        'ontology_storage.edit_queue':   Table<typeof Edit.Row, 'created_at'>;
        'ontology_storage.edit_counter': Table<typeof EditCounter.Row>;
        'ontology_storage.generation':   Table<
            typeof Generation.Row,
            'lease' | 'source_dataset_rid' | 'source_sequence' | 'opened_at' | 'committed_at' | 'ended_at'
        >;
    }
}
