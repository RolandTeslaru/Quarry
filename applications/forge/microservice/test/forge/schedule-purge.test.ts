import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { QueueManager } from '@quarry/platform-kernel/infra/queue';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { ScheduleService } from '@quarry/forge-microservice/services/schedule/schedule.service';
import { ForgeHarness } from '../support/forge-fixtures';

import FireSchedule = Forge.Queue.FireSchedule;

/** A trashed schedule: its timer stays but starts nothing; purged, its timer and row go and its builds keep its RID. */
describe('trashed and purged schedules', () => {

    let harness: ForgeHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await ForgeHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });



    it('removes its timer and its row, and keeps the builds it started', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'clean'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['clean'] }]);

        const schedule = await harness.get(ScheduleService).create(user, Forge.API.Schedule.Create.Request.parse({
            parentRid: projectRid,
            name:      'Hourly clean',
            trigger:   { type: 'time', cron: '0 * * * *', timeZone: 'UTC' },
            target:    { type: 'manual', resourceRids: [datasets.clean] },
        }));

        const { build } = await harness.forge.startBuild(user, Forge.API.Build.Create.Request.parse({
            target: schedule.target,
        }), schedule.rid);

        expect(await harness.get(QueueManager).schedulerIds(FireSchedule.Definition)).toContain(schedule.rid);

        await harness.trash(user, schedule.rid);
        await harness.get(TrashService).runPurgeHandler(schedule.rid);
        await harness.get(TrashService).runPurgeHandler(schedule.rid);

        expect(await harness.get(QueueManager).schedulerIds(FireSchedule.Definition)).not.toContain(schedule.rid);
        expect(await harness.countRows('forge.schedule', 'rid', schedule.rid)).toBe(0);
        expect(await harness.countRows('forge.build', 'schedule_rid', schedule.rid)).toBe(1);
        expect(await harness.countRows('forge.build', 'rid', build.rid)).toBe(1);
    });



    it("doesn't fire while trashed, and fires again once restored", async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'clean'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['clean'] }]);

        const schedules = harness.get(ScheduleService);
        const schedule = await schedules.create(user, Forge.API.Schedule.Create.Request.parse({
            parentRid: projectRid,
            name:      'Hourly clean',
            trigger:   { type: 'time', cron: '0 * * * *', timeZone: 'UTC' },
            target:    { type: 'manual', resourceRids: [datasets.clean] },
        }));

        await harness.trash(user, projectRid);
        await schedules.fireOnTime(schedule.rid);

        expect(await harness.countRows('forge.build', 'schedule_rid', schedule.rid)).toBe(0);

        await harness.restore(projectRid);
        await schedules.fireOnTime(schedule.rid);

        expect(await harness.countRows('forge.build', 'schedule_rid', schedule.rid)).toBe(1);
    });
});
