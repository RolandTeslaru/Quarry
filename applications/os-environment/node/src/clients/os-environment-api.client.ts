import { Injectable } from '@nestjs/common';
import axios, { type AxiosInstance } from 'axios';
import { OSEnvironment } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { System } from '@quarry/shared/server/system';

/** How long the node waits for one answer from the server. */
const REQUEST_TIMEOUT_MS = 10_000;

/** Between health checks while the server is still starting. */
const WAIT_INTERVAL_MS = 1_000;



// The node's connection to the server's node API (`/api/os-environment/nodes/…`, QUARRY_SERVER_URL), with the node
// token: the only key the node holds.
@Injectable()
export class OSEnvironmentAPIClient {

    private readonly log = System.log.withContext('ServerConnection');

    private readonly http: AxiosInstance = axios.create({
        baseURL: requireEnv('QUARRY_SERVER_URL'),
        headers: { authorization: `Bearer ${requireEnv('OS_ENVIRONMENT_NODE_TOKEN')}` },
        timeout: REQUEST_TIMEOUT_MS,
    });



    // Started together, the node may come up before the server.
    public async waitForServer(): Promise<void> {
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



    public async register(request: OSEnvironment.API.AudienceNode.Register.Request): Promise<OSEnvironment.Node> {
        const { node } = await OSEnvironment.API.AudienceNode.register(this.http, request);

        return node;
    }



    public async heartbeat(rid: OSEnvironment.Node.Rid): Promise<OSEnvironment.Node> {
        const { node } = await OSEnvironment.API.AudienceNode.heartbeat(this.http, rid);

        return node;
    }
}
