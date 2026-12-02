/** Forge's settings from the server's environment, read once at startup, with their defaults. */
export namespace Env {

    /** Jobs run at once on this server (FORGE_JOB_SLOTS); the rest wait in the queue. */
    export const JOB_SLOTS = Number(process.env.FORGE_JOB_SLOTS ?? 2);

    /** The runtime images' tag (FORGE_RUNTIME_TAG): the server's release, so the two always match. */
    export const RUNTIME_TAG = process.env.FORGE_RUNTIME_TAG ?? 'dev';

    /** The server as a job's pod reaches it (FORGE_JOB_SERVER_URL): its runtime calls the server here. */
    export const JOB_SERVER_URL = (process.env.FORGE_JOB_SERVER_URL ?? 'http://host.docker.internal:4000').replace(/\/$/, '');
}
