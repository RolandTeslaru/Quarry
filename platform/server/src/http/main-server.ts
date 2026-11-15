import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import { requestLog } from '@quarry/platform-kernel/http/request-log';

/** The main server's HTTP setup — api.ts's, and the tests'. */
export function configureMainServer(app: NestExpressApplication): void {
    app.use(requestLog);
    app.setGlobalPrefix('api');
    app.useWebSocketAdapter(new WsAdapter(app));            // /socket — plain WebSockets (ws), as in PretzelGraph
    app.enableCors({
        origin:      (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((origin) => origin.trim()),
        credentials: true,
    });
}
