import { Module } from '@nestjs/common';
import { SourceModule } from '../source/source.module';
import { DataConnectionService } from './data-connection.service';

/** What crosses Data Connection's concepts. Its controller is registered by microservice.module. */
@Module({
    imports:   [SourceModule],
    providers: [DataConnectionService],
    exports:   [DataConnectionService],
})
export class DataConnectionModule {}
