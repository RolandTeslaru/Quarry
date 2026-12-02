import type { AddressInfo } from 'node:net';
import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * A test's server: the kernel and the applications its module imports, in this process, on a free port (or `port`) —
 * what the HTTP calls a test makes reach, as the main server's would. QUARRY_SERVER_URL is set to it.
 */
export async function startTestServer(module: Type, port = 0): Promise<NestExpressApplication> {
    const app = await NestFactory.create<NestExpressApplication>(module, { logger: false });

    app.setGlobalPrefix('api');
    // Every interface, as the server listens: job containers reach it at the host's address.
    await app.listen(port);

    const { port: listening } = app.getHttpServer().address() as AddressInfo;

    process.env.QUARRY_SERVER_URL = `http://127.0.0.1:${listening}`;

    return app;
}
