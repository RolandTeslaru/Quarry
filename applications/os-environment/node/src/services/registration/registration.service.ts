import { Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import axios, { isAxiosError } from 'axios';
import { OSEnvironment } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { System } from '@quarry/shared/server/system';
import { config } from '../../config';

/** Between heartbeats: the service reads a node seen within about four of them as Ready. */
const HEARTBEAT_INTERVAL_MS = 10_000;

/** How long the node waits for one answer from the server. */
const REQUEST_TIMEOUT_MS = 10_000;

/** Between health checks while the server is still starting. */
const WAIT_INTERVAL_MS = 1_000;



// The node's membership: registered by name when it starts (its RID comes back), then a heartbeat every 10 s. A
// heartbeat the service answers with 404 (it no longer knows the node) registers it again. It talks to the server's
// node API (`/api/os-environment/nodes/…`, QUARRY_SERVER_URL) with the node token, the only key the node holds.
@Injectable()
export class RegistrationService implements OnApplicationBootstrap, OnApplicationShutdown {

    private readonly log = System.log.withContext('NodeRegistration');

    private readonly http = axios.create({
        baseURL: requireEnv('QUARRY_SERVER_URL'),
        headers: { authorization: `Bearer ${requireEnv('OS_ENVIRONMENT_NODE_TOKEN')}` },
        timeout: REQUEST_TIMEOUT_MS,
    });

    private node:  OSEnvironment.Node | undefined;
    private timer: ReturnType<typeof setInterval> | undefined;



    // Before the node listens: started together, it may come up before the server.
    public async onApplicationBootstrap(): Promise<void> {
        await this.waitForServer();
        await this.register();

        this.timer = setInterval(() => void this.heartbeat(), HEARTBEAT_INTERVAL_MS);
    }



    public onApplicationShutdown(): void {
        clearInterval(this.timer);
    }



    private async waitForServer(): Promise<void> {
        for (let attempt = 1; ; attempt++) {
            try {
                await this.http.get('/api/health', { timeout: 2_000 });

                return;
            }
            catch {
                if (attempt % 10 === 0)
                    this.log.info(`Waiting for the server at ${requireEnv('QUARRY_SERVER_URL')}…`);

                await new Promise((resolve) => setTimeout(resolve, WAIT_INTERVAL_MS));
            }
        }
    }



    private async register(): Promise<void> {
        const { node } = await OSEnvironment.API.AudienceNode.register(this.http, { name: config.name, url: config.url });

        this.node = node;

        this.log.info('Registered', {
            rid:  node.rid,
            name: node.name,
            url:  node.url,
        });
    }



    // A beat that fails is logged and the next one tries again: the service reads the gap as the node being Lost.
    private async heartbeat(): Promise<void> {
        try {
            const { node } = await OSEnvironment.API.AudienceNode.heartbeat(this.http, this.node!.rid);

            this.node = node;
        }
        catch (error) {
            if (isAxiosError(error) && error.response?.status === 404)
                return this.register();

            this.log.warning('Heartbeat failed', { error: isAxiosError(error) ? error.message : error });
        }
    }
}
