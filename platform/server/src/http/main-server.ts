import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import { json, Router } from 'express';
import { requestLog } from '@quarry/platform-kernel/http/request-log';

const GRAPH_BODY_LIMIT = '5mb';

/** The main server's HTTP setup — api.ts's, and the tests'. */
export function configureMainServer(app: NestExpressApplication): void {
    app.use(requestLog);

    // Graphs carry every placement and link in one request, and lists of objects every RID. Others keep the default.
    const graphs = Router();
    const parse  = json({ limit: GRAPH_BODY_LIMIT });

    graphs.put('/api/constellations/:rid', parse);
    graphs.post('/api/ontology/objects/wayfinder/:operation', parse);
    graphs.post('/api/ontology/objects/get-metas', parse);
    graphs.post('/api/ontology/objects/group', parse);
    app.use(graphs);

    app.setGlobalPrefix('api');
    app.useWebSocketAdapter(new WsAdapter(app));            // /socket — plain WebSockets (ws), as in PretzelGraph
    app.enableCors({
        origin:      (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((origin) => origin.trim()),
        credentials: true,
    });
}
