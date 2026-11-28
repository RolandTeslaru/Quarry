import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { Audit } from '@quarry/shared/domain';
import { QUEUE_PREFIX, redisConnection } from '@quarry/shared/server/redis';
import { AuditRecordProcessor } from './processors/audit-record.processor';

/** For container probes: up, and able to reach Redis (where its jobs live). */
@Controller('health')
export class HealthController {

    constructor(@InjectQueue(Audit.Queue.Record.Definition.name) private readonly queue: Queue) {}

    @Get()
    async health() {
        try {
            // ioredis under BullMQ's client type. BullMQ needs maxRetriesPerRequest: null, so a dead Redis
            // would hang the command forever — the probe gives up after a second instead.
            const redis = (await this.queue.client) as unknown as { ping(): Promise<string> };

            await Promise.race([redis.ping(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1_000))]);
        }
        catch {
            throw new ServiceUnavailableException({ ok: false, worker: 'system', redis: 'down' });
        }

        return { ok: true, worker: 'system', redis: 'up' };
    }
}

/**
 * The system worker: storing audit records (audit.record, from every server's outbox). No database: the Postgres
 * part is a server /internal endpoint. Housekeeping isn't here: the server's sweeps run themselves (@Sweep).
 */
@Module({
    imports: [
        BullModule.forRootAsync({ useFactory: () => ({ connection: redisConnection(), prefix: QUEUE_PREFIX }) }),
        BullModule.registerQueue({ name: Audit.Queue.Record.Definition.name }),
    ],
    controllers: [HealthController],
    providers:   [AuditRecordProcessor],
})
export class WorkerModule {}
