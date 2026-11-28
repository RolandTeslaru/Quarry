import { Processor } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { Audit } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { AuditService } from './audit.service';

/** Audit records from the outbox, stored and acked — stored once, however often delivered. */
@Processor(Audit.Queue.Record.Definition.name, { concurrency: 4 })
export class AuditRecordProcessor extends JobProcessor<typeof Audit.Queue.Record.Definition> {

    protected readonly definition = Audit.Queue.Record.Definition;

    constructor(
        private readonly audit: AuditService,
    ) {
        super();
    }

    protected async handle(record: Audit.Queue.Record.Job, raw: Job): Promise<Record<string, never>> {
        await this.audit.store(String(raw.id), record);

        return {};
    }
}
