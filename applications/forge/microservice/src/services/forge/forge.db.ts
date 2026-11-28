import { z } from 'zod';
import { Dataset, Forge, Foundations, Gatekeeper, Identity, Library } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';
import type { Table } from '@quarry/platform-kernel/db/table';
import type { IdentityDB } from '@quarry/platform-kernel/services/Identity/identity.db';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

/** The `forge` schema: recipes, builds, jobs, and the locks on what builds write. */
export namespace ForgeDB {

    export namespace Recipe {
        export const Row = z.object({
            rid:          Forge.Recipe.Rid,
            producer_rid: Library.Resource.Rid,
            branch:       Foundations.Branch,
            runtime_config: Forge.Runtime.Config,
            dependencies: Gatekeeper.Scope.Schema,
            compute:      Forge.Recipe.Compute,
            published_by: Identity.User.Rid.nullable(),
            published_at: z.date(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row, inputDatasetRids: Dataset.Rid[], outputs: Forge.Recipe['outputs']) =>
            Forge.Recipe.Schema.parse({
                rid:               row.rid,
                producerRid:       row.producer_rid,
                branch:            row.branch,
                runtimeConfig:     row.runtime_config,
                inputDatasetRids,
                dependencies:      row.dependencies,
                outputs,
                compute:           row.compute,
                publishedBy:       row.published_by,
                publishedAt:       row.published_at,
            });
    }

    export namespace RecipeInputDataset {
        export const Row = z.object({
            recipe_rid: Forge.Recipe.Rid,
            dataset_rid:  Dataset.Rid,
        });
        export type Row = z.infer<typeof Row>;
    }

    export namespace RecipeOutput {
        export const Row = z.object({
            recipe_rid:   Forge.Recipe.Rid,
            resource_rid: Library.Resource.Rid,
            output:       Forge.Recipe.Output,
        });
        export type Row = z.infer<typeof Row>;
    }

    export namespace CurrentRecipe {
        export const Row = z.object({
            resource_rid: Library.Resource.Rid,
            branch:       Foundations.Branch,
            recipe_rid: Forge.Recipe.Rid,
        });
        export type Row = z.infer<typeof Row>;
    }

    export namespace Build {
        export const Row = z.object({
            rid:               Forge.Build.Rid,
            branch:            Foundations.Branch,
            fallback_branches: Foundations.Branch.array(),
            target:            Forge.Build.Target,
            plan:              Forge.Build.Plan.Schema,
            force_build:       z.boolean(),
            failure_strategy:  Forge.Build.FailureStrategy.Schema,
            status:            Forge.Build.Status,
            created_by:        Identity.User.Rid.nullable(),
            schedule_rid:      Forge.Schedule.Rid.nullable(),
            created_at:        z.date(),
            finished_at:       z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => Forge.Build.Schema.parse({
            rid:              row.rid,
            branch:           row.branch,
            fallbackBranches: row.fallback_branches,
            target:           row.target,
            plan:             row.plan,
            forceBuild:       row.force_build,
            failureStrategy:  row.failure_strategy,
            status:           row.status,
            createdBy:        row.created_by,
            scheduleRid:      row.schedule_rid,
            createdAt:        row.created_at,
            finishedAt:       row.finished_at,
        });
    }

    export namespace Job {
        export const Row = z.object({
            rid:          Forge.Job.Rid,
            build_rid:    Forge.Build.Rid,
            recipe_rid: Forge.Recipe.Rid,
            status:       Forge.Job.Status,
            attempt:      z.number().int(),
            failure:      z.object({ message: z.string() }).nullable(),
            inputs:       z.record(Dataset.Rid, Dataset.Sequence).nullable(),
            scheduled_at: z.date().nullable(),
            started_at:   z.date().nullable(),
            heartbeat_at: z.date().nullable(),
            finished_at:  z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => Forge.Job.Schema.parse({
            rid:         row.rid,
            buildRid:    row.build_rid,
            recipeRid:  row.recipe_rid,
            status:      row.status,
            attempt:     row.attempt,
            inputs:      row.inputs,
            failure:     row.failure,
            scheduledAt: row.scheduled_at,
            startedAt:   row.started_at,
            heartbeatAt: row.heartbeat_at,
            finishedAt:  row.finished_at,
        });
    }

    export namespace Schedule {
        export const Row = z.object({
            rid:              Forge.Schedule.Rid,
            type:             z.literal('schedule'),
            trigger:          Forge.Schedule.Trigger.Schema,
            target:           Forge.Build.Target,
            force_build:      z.boolean(),
            failure_strategy: Forge.Build.FailureStrategy.Schema,
            owner_rid:        Identity.User.Rid,
            paused:           z.boolean(),
            last_firing:      Forge.Schedule.Firing.Schema.nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row, resource: LibraryDB.Resource.Row) => Forge.Schedule.Schema.parse({
            ...LibraryDB.Resource.toBase(resource),
            trigger:         row.trigger,
            target:          row.target,
            forceBuild:      row.force_build,
            failureStrategy: row.failure_strategy,
            ownerRid:        row.owner_rid,
            paused:          row.paused,
            lastFiring:      row.last_firing,
        });

        /** A schedule as reads select it: joined with its library row. */
        export type Joined = LibraryDB.Resource.Row & Omit<Row, 'rid' | 'type'>;

        export const fromJoined = (joined: Joined) => {
            const { trigger, target, force_build, failure_strategy, owner_rid, paused, last_firing, ...resource } = joined;

            return toDomain({
                rid:  resource.rid as Forge.Schedule.Rid,
                type: 'schedule',
                trigger, target, force_build, failure_strategy, owner_rid, paused, last_firing,
            }, resource);
        };
    }

    export namespace OutputLock {
        export const Row = z.object({
            resource_rid: Library.Resource.Rid,
            branch:       Foundations.Branch,
            build_rid:    Forge.Build.Rid,
            job_rid:      Forge.Job.Rid,
        });
        export type Row = z.infer<typeof Row>;
    }

    export interface Tables {
        'forge.recipe':                Table<typeof Recipe.Row, 'dependencies' | 'published_at'>;
        'forge.recipe_input_dataset':  Table<typeof RecipeInputDataset.Row>;
        'forge.recipe_output':         Table<typeof RecipeOutput.Row>;
        'forge.current_recipe':        Table<typeof CurrentRecipe.Row>;
        'forge.schedule':                Table<typeof Schedule.Row, 'type' | 'paused' | 'last_firing'>;
        'forge.build':                   Table<typeof Build.Row, 'fallback_branches' | 'force_build' | 'status' | 'schedule_rid' | 'created_at' | 'finished_at'>;
        'forge.job':                     Table<typeof Job.Row, 'status' | 'attempt' | 'failure' | 'inputs' | 'scheduled_at' | 'started_at' | 'heartbeat_at' | 'finished_at'>;
        'forge.output_lock':             Table<typeof OutputLock.Row>;
    }

    export const database = defineDatabase<Tables & LibraryDB.ReadTables & IdentityDB.ReadTables>({ user: 'forge_user', service: 'forge_service' });
}
