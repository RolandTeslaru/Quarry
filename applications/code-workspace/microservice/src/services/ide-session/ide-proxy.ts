import * as http from 'node:http';
import * as net from 'node:net';
import type { Duplex } from 'node:stream';
import { Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { Kubes } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { CodeWorkspaceService } from '../../code-workspace.service';
import { Env } from '../../domain/env';
import { IDESession } from '../../domain/ide-session';
import type { IDESessionService } from './ide-session.service';

const log = System.log.withContext('IDEProxy');

type Target = { secret: string; address: Kubes.Environ.Address };



// The IDE proxy, on its own port (CODE_WORKSPACE_IDE_PROXY_PORT): the only one browsers reach sessions on. Forwards
// `/s/<secret>/…` — HTTP and WebSocket upgrades — to that session's VS Code, path unchanged (VS Code serves under the
// same base path). Each request is use, so a session in use isn't put to sleep. A secret the server didn't sign, a
// session never opened or asleep, and every other path get a 404 or 502: open the workspace again. Each request opens
// a new connection to the session: a pod made again or woken isn't the one a kept connection went to.
@Injectable()
export class IDEProxy implements OnApplicationBootstrap, OnApplicationShutdown {

    private server: http.Server | undefined;

    constructor(
        private readonly codeWorkspaces: CodeWorkspaceService,
    ) {}


    public onApplicationBootstrap(): void {

        this.server = createIDEProxy(this.codeWorkspaces.ideSessions).listen(Env.IDE_PROXY_PORT);

        log.info('IDE proxy listening', { port: Env.IDE_PROXY_PORT, url: Env.IDE_PROXY_URL });
    }


    public onApplicationShutdown(): void {
        this.server?.close();
    }
}



function createIDEProxy(sessions: IDESessionService): http.Server {

    const server = http.createServer((request, response) => {
        void getTarget(request, sessions).then(target => {
            if (!target) {
                response.writeHead(404).end('No such session — open the workspace again');

                return;
            }

            proxyRequest(request, response, target, sessions);
        });
    });

    server.on('upgrade', (request: http.IncomingMessage, socket: Duplex, head: Buffer) => {
        void getTarget(request, sessions).then(target => {
            if (!target) {
                socket.end('HTTP/1.1 404 Not Found\r\n\r\n');

                return;
            }

            proxyUpgrade(request, socket, head, target, sessions);
        });
    });

    return server;
}



async function getTarget(request: http.IncomingMessage, sessions: IDESessionService): Promise<Target | null> {

    const secret = IDESession.PATH.exec(request.url ?? '')?.[1];

    if (!secret)
        return null;

    try {
        const address = await sessions.getAddress(secret);

        return address ? { secret, address } : null;
    }
    catch (error) {
        log.warning('Finding a session failed', { error: error instanceof Error ? error.message : String(error) });

        return null;
    }
}



function proxyRequest(request: http.IncomingMessage, response: http.ServerResponse, target: Target, sessions: IDESessionService): void {

    const { host, port } = target.address;

    const upstream = http.request({
        host,
        port,
        method:  request.method,
        path:    request.url,
        headers: request.headers,
        agent:   false,
    }, upstreamResponse => {
        response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
        upstreamResponse.pipe(response);
    });

    upstream.on('error', error => {
        log.warning('Upstream request failed', { port, error: error.message });

        sessions.forget(target.secret);

        if (!response.headersSent)
            response.writeHead(502);

        response.end('The session is asleep or restarting — open the workspace again');
    });

    request.pipe(upstream);
}



/** Replays the upgrade request to VS Code, then pipes both ways; every frame from the browser is use. */
function proxyUpgrade(request: http.IncomingMessage, socket: Duplex, head: Buffer, target: Target, sessions: IDESessionService): void {

    const { host, port } = target.address;

    const upstream = net.connect(port, host, () => {
        upstream.write(`${request.method} ${request.url} HTTP/${request.httpVersion}\r\n`);

        for (let index = 0; index < request.rawHeaders.length; index += 2)
            upstream.write(`${request.rawHeaders[index]}: ${request.rawHeaders[index + 1]}\r\n`);

        upstream.write('\r\n');

        if (head.length > 0)
            upstream.write(head);

        socket.pipe(upstream).pipe(socket);
    });

    socket.on('data', () => sessions.touch(target.secret));

    const close = () => {
        upstream.destroy();
        socket.destroy();
    };

    upstream.on('error', () => {
        sessions.forget(target.secret);
        close();
    });

    socket.on('error', close);
    upstream.on('close', close);
    socket.on('close', close);
}
