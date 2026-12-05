import { Images } from '@quarry/shared/domain';

/** Code Workspaces' settings from the server's environment, read once at startup, with their defaults. */
export namespace Env {

    /** Check runs at once on this server (CODE_WORKSPACE_CHECK_SLOTS); the rest wait in the queue. */
    export const CHECK_SLOTS = Number(process.env.CODE_WORKSPACE_CHECK_SLOTS ?? 2);

    /** The images' tag (QUARRY_IMAGE_TAG): the server's release. */
    export const IMAGE_TAG = process.env.QUARRY_IMAGE_TAG ?? Images.DEFAULT_TAG;

    /** The IDE image: sessions' and check runs'. */
    export const IDE_IMAGE = Images.getImage(Images.CodeWorkspaceIDE.NAME, IMAGE_TAG);

    /** The server as containers reach it (CODE_WORKSPACE_SESSION_SERVER_URL): for clones, and the steps' calls. */
    export const SESSION_SERVER_URL = (process.env.CODE_WORKSPACE_SESSION_SERVER_URL ?? 'http://host.docker.internal:4000').replace(/\/$/, '');

    /** The IDE proxy's port (CODE_WORKSPACE_IDE_PROXY_PORT): the only one browsers reach a session on. */
    export const IDE_PROXY_PORT = Number(process.env.CODE_WORKSPACE_IDE_PROXY_PORT ?? 4103);

    /** Where browsers reach the IDE proxy (CODE_WORKSPACE_IDE_PROXY_URL). */
    export const IDE_PROXY_URL = (process.env.CODE_WORKSPACE_IDE_PROXY_URL ?? `http://127.0.0.1:${IDE_PROXY_PORT}`).replace(/\/$/, '');

    /** Where browsers reach Quarry itself (CODE_WORKSPACE_APP_URL): the extension's "open in Quarry" links. */
    export const APP_URL = (process.env.CODE_WORKSPACE_APP_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');

    /** A session unused this long is put to sleep (CODE_WORKSPACE_SESSION_IDLE_MINUTES). */
    export const SESSION_IDLE_MINUTES = Number(process.env.CODE_WORKSPACE_SESSION_IDLE_MINUTES ?? 30);
}
