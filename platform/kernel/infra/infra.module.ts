import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache';
import { QueueManager } from './queue';
import { Lake } from './lake';
import { DuckDb } from './duckdb';

/** Shared clients: the queue producer, the bucket, and the server's cache. */
@Global()
@Module({
    providers: [QueueManager, Lake, DuckDb, CacheService],
    exports:   [QueueManager, Lake, DuckDb, CacheService],
})
export class InfraModule {}
