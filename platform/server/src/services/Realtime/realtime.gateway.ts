import type { IncomingMessage } from 'node:http';
import type { OnModuleDestroy } from '@nestjs/common';
import { type OnGatewayConnection, type OnGatewayDisconnect, WebSocketGateway } from '@nestjs/websockets';
import { WebSocket } from 'ws';
import { CodeWorkspace, Forge, Holocron, Identity, type Library, Realtime } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { redisSubscriber } from '@quarry/platform-kernel/infra/redis';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { ForgeService } from '@quarry/forge-microservice';

const log = System.log.withContext('Realtime');

/**
 * The browser's live connection (after PretzelGraph's RealtimeGateway): one
 * WebSocket at /socket, authenticated by `?token=<GoTrue JWT>`. A client sends
 * `{ action: 'subscribe' | 'unsubscribe', channels }`; Redis messages on its
 * channels are relayed to it.
 *
 * Unlike PretzelGraph, every subscribe is authorized: a channel names what it's
 * about, and the user must be able to see that — read a workspace or an object
 * type, see a build (discover on one of its targets), or be the owner of a
 * personal channel. Unknown channels are refused, one by one: the rest of a
 * batch still goes through.
 */
@WebSocketGateway({ path: '/socket' })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {

    private readonly redis = redisSubscriber();

    private readonly subscriptions = new Map<Realtime.Channel, Set<WebSocket>>();

    private readonly principals = new WeakMap<WebSocket, Principal.User>();

    constructor(
        private readonly identity:   IdentityService,
        private readonly gatekeeper: GatekeeperService,
        private readonly forge:      ForgeService,
    ) {
        this.redis.on('message', (channel: string, message: string) => {
            for (const socket of this.subscriptions.get(Realtime.Channel.parse(channel)) ?? []) {
                if (socket.readyState === WebSocket.OPEN)
                    socket.send(message);
            }
        });
    }

    async handleConnection(socket: WebSocket, request: IncomingMessage): Promise<void> {
        // Messages can arrive while the token is checked: hold them until it's done.
        const pending: string[] = [];
        let authenticated = false;

        socket.on('message', (data) => {
            const raw = data.toString();

            if (!authenticated) {
                pending.push(raw);

                return;
            }

            void this.handleMessage(socket, raw);
        });

        const token = new URL(request.url ?? '', 'http://socket').searchParams.get('token');

        if (!token) {
            socket.close(1008, 'Missing token');

            return;
        }

        try {
            this.principals.set(socket, await this.identity.verifyUserToken(token));
        }
        catch {
            socket.close(1008, 'Invalid token, or not a member of this workspace');

            return;
        }

        authenticated = true;

        for (const raw of pending)
            void this.handleMessage(socket, raw);
    }

    async onModuleDestroy(): Promise<void> {
        await this.redis.quit();
    }

    handleDisconnect(socket: WebSocket): void {
        for (const channel of [...this.subscriptions.keys()])
            this.remove(socket, channel);
    }

    private async handleMessage(socket: WebSocket, raw: string): Promise<void> {
        let message: Realtime.ClientMessage;

        try {
            message = Realtime.ClientMessage.parse(JSON.parse(raw));
        }
        catch {
            log.warning('Ignored a malformed socket message');

            return;
        }

        if (message.action === 'unsubscribe') {
            for (const channel of message.channels)
                this.remove(socket, channel);

            return;
        }

        await this.subscribe(socket, message.channels);
    }

    private async subscribe(socket: WebSocket, channels: Realtime.Channel[]): Promise<void> {
        // Set before any message is handled.
        const principal = this.principals.get(socket)!;
        const allowed   = await this.getAllowed(principal, channels);

        for (const channel of channels) {
            if (!allowed.has(channel)) {
                const refusal: Realtime.Event.Forbidden = { channel, type: 'forbidden', message: 'Not allowed on this channel' };

                socket.send(JSON.stringify(refusal));

                continue;
            }

            if (!this.subscriptions.has(channel)) {
                this.subscriptions.set(channel, new Set());
                void this.redis.subscribe(channel);
            }

            this.subscriptions.get(channel)!.add(socket);
        }
    }

    /** The channels this user may hear. Those about a resource are checked together, in one query. */
    private async getAllowed(principal: Principal.User, channels: Realtime.Channel[]): Promise<Set<Realtime.Channel>> {
        const allowed      = new Set<Realtime.Channel>();
        const resourceRids = new Map<Realtime.Channel, Library.Resource.Rid>();

        for (const channel of channels) {
            const resourceRid = CodeWorkspace.Event.workspaceOf(channel) ?? Holocron.Event.objectTypeOf(channel);

            if (resourceRid)
                resourceRids.set(channel, resourceRid);
            else if (await this.mayListen(principal, channel))
                allowed.add(channel);
        }

        const readable = await this.gatekeeper.filter(principal, 'read', [...resourceRids.values()]);

        for (const [channel, resourceRid] of resourceRids)
            if (readable.has(resourceRid))
                allowed.add(channel);

        return allowed;
    }

    /** Whether this user may hear a channel that isn't about a resource: a build's, or a personal one. */
    private async mayListen(principal: Principal.User, channel: Realtime.Channel): Promise<boolean> {
        const buildRid = Forge.Event.buildOf(channel);

        if (buildRid)
            return this.maySeeBuild(principal, buildRid);

        const userRid = Identity.Event.userOf(channel);

        if (userRid)
            return userRid === principal.userRid;

        return false;
    }

    /** A build isn't a library resource: whether the user sees it is Forge's call (RLS on forge.build). */
    private async maySeeBuild(principal: Principal.User, buildRid: Forge.Build.Rid): Promise<boolean> {
        return this.forge.getBuild(principal, buildRid).then(() => true, () => false);
    }

    private remove(socket: WebSocket, channel: Realtime.Channel): void {
        const sockets = this.subscriptions.get(channel);

        if (!sockets)
            return;

        sockets.delete(socket);

        if (sockets.size === 0) {
            this.subscriptions.delete(channel);
            void this.redis.unsubscribe(channel);
        }
    }
}
