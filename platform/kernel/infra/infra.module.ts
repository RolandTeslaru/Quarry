import { Global, Module } from '@nestjs/common';
import { QueueManager } from './queue';
import { Lake } from './lake';

/** Shared clients: the queue producer and the bucket. */
@Global()
@Module({
    providers: [QueueManager, Lake],
    exports:   [QueueManager, Lake],
})
export class InfraModule {}
