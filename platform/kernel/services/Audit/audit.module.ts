import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { Audit } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { AuditRecordProcessor } from './audit-record.processor';
import { AuditRepository } from './audit.repository';
import { AuditService } from './audit.service';

@Global()
@Module({
    imports: [
        DurableModule.registerQueue(Audit.DurableQueue.Record),
        BullModule.registerQueue({ name: Audit.Queue.Record.Definition.name }),
    ],
    providers: [AuditService, AuditRepository, AuditRecordProcessor],
    exports:   [AuditService, AuditRepository],
})
export class AuditModule {}
