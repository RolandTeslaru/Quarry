import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { DataConnectionHarness } from '../support/data-connection-fixtures';

const FIRST_PAGE = Library.API.Resource.ListChildren.Request.parse({});

/**
 * Syncs: creating one, with its output dataset and its recipe, published by its source, listing and deleting them.
 */
describe('syncs', () => {

    let harness: DataConnectionHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await DataConnectionHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    describe('creating', () => {

        it('creates the sync and its output dataset, in the folder asked for', async () => {
            const { source, projectRid } = await harness.createSource(user);
            const sync = await harness.createSync(user, source);

            const dataset = await harness.datasets.get(user, sync.outputDatasetRid);

            expect(sync).toMatchObject({ sourceRid: source.rid, schedule: null, enabled: true, createdBy: user.userRid });
            expect(dataset).toMatchObject({ parentRid: projectRid, lastSequence: 0 });
        });

        it("publishes its recipe: the source, as producer and input, to its dataset as a snapshot, with its config", async () => {
            const { source } = await harness.createSource(user);
            const sync = await harness.createSync(user, source);

            const recipe = await harness.getCurrentRecipe(user, sync.outputDatasetRid);

            expect(recipe).toMatchObject({
                producerRid:   source.rid,
                runtimeConfig: {
                    type:             'data-connection',
                    sourceRid:        source.rid,
                    syncRid:          sync.rid,
                    syncConfig:       sync.config,
                    outputDatasetRid: sync.outputDatasetRid,
                },
                inputs: {
                    [source.rid]: {
                        kind:             'source',
                        gatekeeperAction: 'write',
                    },
                },
                outputs: {
                    [sync.outputDatasetRid]: {
                        kind:        'dataset',
                        transaction: { type: 'snapshot' },
                    },
                },
            });
        });

        it("keeps the source's other syncs' recipes when another is created", async () => {
            const { source } = await harness.createSource(user);
            const first = await harness.createSync(user, source);
            const second = await harness.createSync(user, source);

            const firstRecipe  = await harness.getCurrentRecipe(user, first.outputDatasetRid);
            const secondRecipe = await harness.getCurrentRecipe(user, second.outputDatasetRid);

            expect(firstRecipe?.runtimeConfig).toMatchObject({ syncRid: first.rid });
            expect(secondRecipe?.runtimeConfig).toMatchObject({ syncRid: second.rid });
        });

        it("stores the config as the integration's schema parsed it (defaults filled in)", async () => {
            const { source } = await harness.createSource(user);
            const sync = await harness.createSync(user, source);

            expect(sync.config).toEqual({ kind: 'table', schema: 'public', table: 'tools', incrementalColumn: 'updated_at' });
        });

        it("refuses a config the integration doesn't accept: 400, and creates no dataset", async () => {
            const { source, projectRid } = await harness.createSource(user);
            const before = await harness.library.listChildren(user, projectRid, FIRST_PAGE);

            await expect(harness.syncs.create(user, source.rid, {
                name:     'Bad',
                config:   { kind: 'table' },                         // no table
                schedule: null,
                output:   { parentRid: projectRid, name: 'Never' },
            })).rejects.toBeInstanceOf(BadRequestException);

            expect(await harness.library.listChildren(user, projectRid, FIRST_PAGE)).toEqual(before);
        });

        it('refuses a second sync into an existing name — the dataset name is taken: 409', async () => {
            const { source, projectRid } = await harness.createSource(user);
            const request = { name: 'Twice', config: { kind: 'table', table: 'tools' }, schedule: null, output: { parentRid: projectRid, name: 'Same name' } };

            await harness.syncs.create(user, source.rid, request);

            await expect(harness.syncs.create(user, source.rid, request)).rejects.toBeInstanceOf(ConflictException);
        });
    });

    describe('listing', () => {

        it("lists a source's syncs by name — and only that source's", async () => {
            const { source } = await harness.createSource(user);
            const { source: other } = await harness.createSource(user);
            const a = await harness.createSync(user, source);
            const b = await harness.createSync(user, source);

            await harness.createSync(user, other);

            const listed = await harness.syncs.list(user, source.rid);

            expect(listed.map((sync) => sync.rid).sort()).toEqual([a.rid, b.rid].sort());
            expect(listed.map((sync) => sync.name)).toEqual([...listed.map((sync) => sync.name)].sort());
        });
    });

    describe('deleting', () => {

        it("unpublishes its recipe and keeps its dataset; the source's other syncs keep theirs", async () => {
            const { source } = await harness.createSource(user);
            const deleted = await harness.createSync(user, source);
            const kept = await harness.createSync(user, source);

            await harness.syncs.delete(user, source.rid, deleted.rid);

            expect((await harness.syncs.list(user, source.rid)).map((sync) => sync.rid)).toEqual([kept.rid]);
            expect(await harness.getCurrentRecipe(user, deleted.outputDatasetRid)).toBeNull();
            expect(await harness.getCurrentRecipe(user, kept.outputDatasetRid)).not.toBeNull();
            await expect(harness.datasets.get(user, deleted.outputDatasetRid)).resolves.toMatchObject({ rid: deleted.outputDatasetRid });
        });

        it("is for those who may write the source: a viewer is refused, and nothing changes", async () => {
            const { source, projectRid } = await harness.createSource(user);
            const sync = await harness.createSync(user, source);
            const viewer = await harness.createUser('member');

            await harness.grant(user, projectRid, viewer, 'viewer');

            await expect(harness.syncs.delete(viewer, source.rid, sync.rid)).rejects.toBeInstanceOf(ForbiddenException);
            expect(await harness.getCurrentRecipe(user, sync.outputDatasetRid)).not.toBeNull();
        });

        it("404s a sync of another source", async () => {
            const { source } = await harness.createSource(user);
            const other = await harness.createSource(user);
            const sync = await harness.createSync(user, other.source);

            await expect(harness.syncs.delete(user, source.rid, sync.rid)).rejects.toBeInstanceOf(NotFoundException);
        });
    });
});
