import { Processor } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { Dataset, type Durable, Foundations, Holocron } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OutboxRepository } from '@quarry/platform-kernel/infra/durable/outbox/outbox.repository';
import { HolocronService } from '../holocron.service';

const Listener = Holocron.EventListener.BackingDatasetUpdated;

const SERVICE = Principal.SELF('holocron.backing-dataset-updated');


// Catalog's dataset updates, every one, in the server: a new version of a dataset on main indexes every object type it
// backs again, started by Holocron's account. A dataset no object type is backed by, Holocron's own edits and merged
// datasets included: nothing, answered from the cache (listObjectTypesBackedBy).
// Acked once handled; one that fails isn't, so the durable queues' sweep sends it again, an object type still building
// included: its build holds its outputs, so its indexation starts again once that one has finished.
@Processor(Listener.name, { concurrency: 2 })
export class BackingDatasetUpdatedProcessor extends JobProcessor<typeof Listener.queue> {

    protected readonly definition = Listener.queue;

    public constructor(
        private readonly holocron: HolocronService,
        private readonly outbox:   OutboxRepository,
    ) {
        super();
    }



    protected async handle(event: Durable.Event.PayloadOf<typeof Listener.event>, raw: Job): Promise<Record<string, never>> {

        const { targetRid, branch } = event.transaction;

        if (branch === Foundations.MAIN_BRANCH) {
            const objectTypes = await this.holocron.listObjectTypesBackedBy(Dataset.Rid.parse(targetRid));

            for (const objectType of objectTypes)
                await this.holocron.startObjectTypeIndexation(Holocron.ACCOUNT, objectType.rid);
        }

        await this.outbox.ackAlone(SERVICE, Listener.name, [String(raw.id)]);

        return {};
    }
}
