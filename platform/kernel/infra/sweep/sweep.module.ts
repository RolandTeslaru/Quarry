import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { SweepService } from './sweep.service';

/** The server's sweeps: every `@Sweep` method, run on its definition's ticks. Once per server, in KernelModule. */
@Module({
    imports:   [DiscoveryModule],
    providers: [SweepService],
    exports:   [SweepService],
})
export class SweepModule {}
