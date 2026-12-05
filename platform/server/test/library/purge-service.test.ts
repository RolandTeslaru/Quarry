import { Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Library, LineageExplorer } from '@quarry/shared/domain';
import { destroyPool } from '@quarry/platform-kernel/db/pool';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';

// Stand-ins for a service's handler: they only note what they were asked to purge.
@Injectable()
class ExplorationPurger {

    public readonly purged: Library.Resource.Rid[] = [];

    // Private, as real handlers are: TrashService still finds it.
    @Purges('lineage-exploration')
    private async purgeExploration(rid: Library.Resource.Rid): Promise<void> {
        this.purged.push(rid);
    }
}

@Injectable()
class SecondExplorationPurger {

    @Purges('lineage-exploration')
    public async purgeExploration(): Promise<void> {}
}

@Module({ imports: [KernelModule], providers: [ExplorationPurger] })
class OneHandlerModule {}

@Module({ imports: [KernelModule], providers: [ExplorationPurger, SecondExplorationPurger] })
class TwoHandlersModule {}

/** TrashService finds each type's `@Purges` handler among the providers on boot. */
describe('purge handlers', () => {

    let app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>;
    let trash: TrashService;

    beforeAll(async () => {
        app = await NestFactory.createApplicationContext(OneHandlerModule, { logger: false });
        trash = app.get(TrashService);
    });

    afterAll(async () => {
        await app.close();
        await destroyPool();
    });

    it("runs the handler of the resource's type, with its RID", async () => {
        const rid = LineageExplorer.Exploration.createRid();

        await trash.runPurgeHandler(rid);

        expect(app.get(ExplorationPurger).purged).toEqual([rid]);
    });

    it('runs nothing for a type without a handler', async () => {
        expect(trash.hasPurgeHandler('lineage-exploration')).toBe(true);
        expect(trash.hasPurgeHandler('folder')).toBe(false);

        await expect(trash.runPurgeHandler(Library.Folder.createRid())).resolves.toBeUndefined();
    });

    it('refuses to boot with two handlers for one type', async () => {
        await expect(NestFactory.createApplicationContext(TwoHandlersModule, { logger: false, abortOnError: false }))
            .rejects.toThrow('Two purge handlers for lineage-exploration');
    });
});
