import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { RealtimeService } from '@quarry/platform-kernel/services/Realtime/realtime.service';
import { ScheduleRepository } from '@quarry/forge-microservice/services/schedule/schedule.repository';
import { ScheduleService } from '@quarry/forge-microservice/services/schedule/schedule.service';
import { ForgeHarness } from '../support/forge-fixtures';



describe('schedule firing', () => {

    let harness:   ForgeHarness;
    let schedules: ScheduleService;
    let user:      Principal.User;

    beforeAll(async () => {
        harness   = await ForgeHarness.start();
        schedules = harness.get(ScheduleService);
        user      = await harness.createUser();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    afterAll(async () => {
        await harness.stop();
    });



    async function createSchedule() {

        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'clean'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{
            name:    'clean',
            inputs:  ['raw'],
            outputs: ['clean'],
        }]);

        return schedules.create(user, Forge.API.Schedule.Create.Request.parse({
            parentRid:  projectRid,
            name:       'Clean after build',
            forceBuild: true,
            trigger:    {
                type:        'event',
                event:       'dataset-built',
                datasetRids: [datasets.raw],
            },
            target:     {
                type:         'manual',
                resourceRids: [datasets.clean],
            },
        }));
    }



    it('keeps the first build and records a second firing that could not lock its output', async () => {

        const schedule = await createSchedule();
        const first    = await schedules.run(user, schedule.rid);
        const second   = await schedules.run(user, schedule.rid);

        expect(first.lastFiring?.outcome).toBe('started');
        expect(second.lastFiring).toMatchObject({
            outcome:  'failed',
            buildRid: null,
            message:  expect.stringContaining('Already being built'),
        });
        expect(await harness.countRows('forge.build', 'schedule_rid', schedule.rid)).toBe(1);
    });



    it('records a failed readback without keeping the build, its locks or its relay', async () => {

        const schedule = await createSchedule();
        const relay    = vi.spyOn(harness.durableQueues, 'relay');
        const announce = vi.spyOn(harness.get(RealtimeService), 'emitEvent');

        vi.spyOn(harness.forge, 'getBuild').mockRejectedValueOnce(new Error('Readback failed'));

        const failed = await schedules.run(user, schedule.rid);

        expect(failed.lastFiring).toMatchObject({
            outcome:  'failed',
            buildRid: null,
            message:  'Readback failed',
        });
        expect((await schedules.get(user, schedule.rid)).lastFiring).toEqual(failed.lastFiring);
        expect(await harness.countRows('forge.build', 'schedule_rid', schedule.rid)).toBe(0);
        expect(relay).not.toHaveBeenCalled();
        expect(announce).not.toHaveBeenCalled();

        const retry = await schedules.run(user, schedule.rid);

        expect(retry.lastFiring?.outcome).toBe('started');
        expect(await harness.countRows('forge.build', 'schedule_rid', schedule.rid)).toBe(1);
        expect(announce).toHaveBeenCalledOnce();
    });



    it('rolls back a successful attempt when recording the firing fails', async () => {

        const schedule = await createSchedule();
        const relay    = vi.spyOn(harness.durableQueues, 'relay');
        const announce = vi.spyOn(harness.get(RealtimeService), 'emitEvent');
        const failure  = new Error('Recording failed');

        vi.spyOn(harness.get(ScheduleRepository), 'recordFiring').mockRejectedValueOnce(failure);

        await expect(schedules.run(user, schedule.rid)).rejects.toBe(failure);

        expect((await schedules.get(user, schedule.rid)).lastFiring).toBeNull();
        expect(await harness.countRows('forge.build', 'schedule_rid', schedule.rid)).toBe(0);
        expect(relay).not.toHaveBeenCalled();
        expect(announce).not.toHaveBeenCalled();
    });
});
