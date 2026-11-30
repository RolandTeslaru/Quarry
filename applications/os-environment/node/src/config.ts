import * as os from 'node:os';

const port = Number(process.env.OS_ENVIRONMENT_NODE_PORT ?? 4110);

/**
 * The node's settings, from its env. Its name is its identity across restarts: the same name gets the same row, and
 * its stable environs with it. Its URL is where the service calls it back, set explicitly on another machine (its
 * Tailscale name): a machine can't tell which of its addresses others reach it on. It listens on this machine only
 * unless its host says otherwise: on another machine, its Tailscale IP, never every interface (it execs into containers).
 */
export const config = {
    port,
    host: process.env.OS_ENVIRONMENT_NODE_HOST ?? '127.0.0.1',
    name: process.env.OS_ENVIRONMENT_NODE_NAME ?? os.hostname(),
    url:  process.env.OS_ENVIRONMENT_NODE_URL ?? `http://localhost:${port}`,
};
