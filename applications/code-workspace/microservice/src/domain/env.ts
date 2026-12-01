import { Kubes } from '@quarry/shared/domain';

/** Code Workspaces' settings from the server's environment, read once at startup, with their defaults. */
export namespace Env {

    /** Check runs at once on this server (CODE_WORKSPACE_CHECK_SLOTS); the rest wait in the queue. */
    export const CHECK_SLOTS = Number(process.env.CODE_WORKSPACE_CHECK_SLOTS ?? 2);

    /** The IDE image (CODE_WORKSPACE_IDE_IMAGE): Python, uv, git, quarry.transforms and quarry-check-setup. */
    export const IDE_IMAGE = Kubes.Image.Schema.parse(process.env.CODE_WORKSPACE_IDE_IMAGE ?? 'quarry/code-workspace-ide:dev');

    /** The server as containers reach it (CODE_WORKSPACE_SESSION_SERVER_URL): for clones, and the steps' calls. */
    export const SESSION_SERVER_URL = (process.env.CODE_WORKSPACE_SESSION_SERVER_URL ?? 'http://host.docker.internal:4000').replace(/\/$/, '');
}
