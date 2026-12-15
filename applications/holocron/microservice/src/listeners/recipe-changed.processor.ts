import { Processor } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { type Durable, Foundations, Holocron } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OutboxRepository } from '@quarry/platform-kernel/infra/durable/outbox/outbox.repository';
import { HolocronService } from '../holocron.service';
import { PipelineService } from '../services/pipeline/pipeline.service';

const Listener = Holocron.EventListener.RecipeChanged;

const SERVICE = Principal.SELF('holocron.recipe-changed');


// Forge's recipe changes, in the server: an object type's latest version's merge recipe, published, runs its
// indexation. A recipe removed, another branch, an older version's merged dataset or a dataset no pipeline writes:
// nothing. Each message is acked once it's handled; one that fails isn't, so the durable queues' sweep sends it again.
// Several servers share the queue: each message reaches one of them.
@Processor(Listener.name, { concurrency: 2 })
export class RecipeChangedProcessor extends JobProcessor<typeof Listener.queue> {

    protected readonly definition = Listener.queue;

    public constructor(
        private readonly holocron: HolocronService,
        private readonly pipeline: PipelineService,
        private readonly outbox:   OutboxRepository,
    ) {
        super();
    }



    protected async handle(event: Durable.Event.PayloadOf<typeof Listener.event>, raw: Job): Promise<Record<string, never>> {

        const { datasetRid, branch, recipeRid } = event;

        if (recipeRid !== null && branch === Foundations.MAIN_BRANCH) {
            const pipeline = await this.pipeline.getByMergedDataset(datasetRid);

            if (pipeline)
                await this.holocron.objectType.startIndexation(Holocron.ACCOUNT, pipeline.objectTypeRid);
        }

        await this.outbox.ackAlone(SERVICE, Listener.name, [String(raw.id)]);

        return {};
    }
}
