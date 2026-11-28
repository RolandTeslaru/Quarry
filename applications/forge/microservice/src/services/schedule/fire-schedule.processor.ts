import { Processor } from '@nestjs/bullmq';
import { Forge } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { ScheduleService } from './schedule.service';

import FireSchedule = Forge.Queue.FireSchedule;

// A time schedule's timer, gone off: added by its BullMQ job scheduler, taken by one of the servers.
@Processor(FireSchedule.Definition.name)
export class FireScheduleProcessor extends JobProcessor<typeof FireSchedule.Definition> {

    protected readonly definition = FireSchedule.Definition;

    constructor(
        private readonly schedules: ScheduleService,
    ) {
        super();
    }



    protected async handle(job: FireSchedule.Job): Promise<Record<string, never>> {

        await this.schedules.fireOnTime(job.scheduleRid);

        return {};
    }
}
