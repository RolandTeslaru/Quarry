import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Worker } from 'bullmq';
import { Foundations } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { QueueManager } from '../queue';
import { QUEUE_PREFIX, redisConnection } from '../redis';
import { SWEEP_METADATA } from './sweep.decorator';

import Sweep = Foundations.Sweep;

const log = System.log.withContext('Sweeps');

// Each sweep's one job scheduler, on its own queue: the id the system worker gave them, so a reload replaces theirs.
const SCHEDULER_ID = 'singleton';

// A sweep, as found: its definition, and the method that runs it.
interface FoundSweep {
    readonly definition: Sweep.Definition;
    readonly run:        () => Promise<unknown>;
}


// Every `@Sweep` method in the server, found among the providers on boot. Each gets a BullMQ job scheduler adding a
// tick every `every`, and a worker of its own at concurrency 1: sweeps run beside each other, and none twice at
// once. Tests turn them off (QUARRY_SWEEPS=off) and call the methods themselves.
@Injectable()
export class SweepService implements OnApplicationBootstrap, OnModuleDestroy {

    private readonly workers: Worker[] = [];



    public constructor(
        private readonly discovery: DiscoveryService,
        private readonly scanner:   MetadataScanner,
        private readonly reflector: Reflector,
        private readonly queues:    QueueManager,
    ) {}



    public async onApplicationBootstrap(): Promise<void> {

        if (process.env.QUARRY_SWEEPS === 'off')
            return;

        const sweeps = this.getSweeps();

        for (const sweep of Object.values(sweeps))
            await this.start(sweep);

        const listed = Object.values(sweeps).map(sweep => `${sweep.definition.name} every ${sweep.definition.every / 1000} s`);

        log.info(`Sweeps: ${listed.join(', ')}`);
    }



    // A missed wake-up can wait for the next scheduled tick.
    public ping(definition: Sweep.Definition): void {

        if (process.env.QUARRY_SWEEPS === 'off')
            return;

        void this.queues.add(definition, {}).catch(error => {
            log.warning(`Couldn't wake ${definition.name}`, {
                error: error instanceof Error ? error.message : String(error),
            });
        });
    }



    public async onModuleDestroy(): Promise<void> {

        for (const worker of this.workers)
            await worker.close();
    }



    // By name: a provider in two modules is still one sweep.
    private getSweeps(): Record<Foundations.Queue.Name, FoundSweep> {

        const sweeps: Record<Foundations.Queue.Name, FoundSweep> = {};

        for (const wrapper of this.discovery.getProviders()) {
            const instance = wrapper.instance as Record<string, () => Promise<unknown>> | undefined;

            if (!instance || typeof instance !== 'object')
                continue;

            for (const name of this.scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
                const definition = this.reflector.get<Sweep.Definition | undefined>(SWEEP_METADATA, instance[name]);

                if (definition)
                    sweeps[definition.name] = {
                        definition,
                        run: () => instance[name](),
                    };
            }
        }

        return sweeps;
    }



    // Its scheduler set, and its worker started: each tick runs the method, its result parsed and kept on the job.
    private async start({ definition, run }: FoundSweep): Promise<void> {

        await this.queues.upsertScheduler(definition, SCHEDULER_ID, { every: definition.every }, {});

        const worker = new Worker(
            definition.name,
            async () => {
                try {
                    return definition.result.parse(await run());
                }
                catch (error) {
                    log.error(`${definition.name} failed`, { error: error instanceof Error ? error.message : String(error) });

                    throw error;
                }
            },
            {
                connection:  redisConnection(),
                prefix:      QUEUE_PREFIX,
                concurrency: 1,
            },
        );

        this.workers.push(worker);
    }
}
