import { Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { isAxiosError } from 'axios';
import type { OSEnvironment } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { OSEnvironmentAPIClient } from '../clients/os-environment-api.client';
import { config } from '../config';

/** Between heartbeats: the service reads a node seen within about four of them as Ready. */
const HEARTBEAT_INTERVAL_MS = 10_000;



// The node's membership: registered by name when it starts (its RID comes back), then a heartbeat every 10 s. A
// heartbeat the service answers with 404 (it no longer knows the node) registers it again.
@Injectable()
export class NodeRegistration implements OnApplicationBootstrap, OnApplicationShutdown {

    private readonly log = System.log.withContext('NodeRegistration');

    private node:  OSEnvironment.Node | undefined;
    private timer: ReturnType<typeof setInterval> | undefined;

    constructor(
        private readonly server: OSEnvironmentAPIClient,
    ) {}



    public async onApplicationBootstrap(): Promise<void> {
        await this.register();

        this.timer = setInterval(() => void this.heartbeat(), HEARTBEAT_INTERVAL_MS);
    }



    public onApplicationShutdown(): void {
        clearInterval(this.timer);
    }



    private async register(): Promise<void> {
        this.node = await this.server.register({ name: config.name, url: config.url });

        this.log.info('Registered', {
            rid:  this.node.rid,
            name: this.node.name,
            url:  this.node.url,
        });
    }



    // A beat that fails is logged and the next one tries again: the service reads the gap as the node being Lost.
    private async heartbeat(): Promise<void> {
        try {
            this.node = await this.server.heartbeat(this.node!.rid);
        }
        catch (error) {
            if (isAxiosError(error) && error.response?.status === 404)
                return this.register();

            this.log.warning('Heartbeat failed', { error: isAxiosError(error) ? error.message : error });
        }
    }
}
