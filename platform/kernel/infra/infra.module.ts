import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache';
import { QueueManager } from './queue';
import { Lake } from './lake';

/** Shared clients: the queue producer, the bucket, and the server's cache. */
@Global()
@Module({
    providers: [QueueManager, Lake, CacheService],
    exports:   [QueueManager, Lake, CacheService],
})
export class InfraModule {}
