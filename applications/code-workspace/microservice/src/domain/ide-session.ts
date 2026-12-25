import { createHmac, timingSafeEqual } from 'node:crypto';
import { CodeWorkspace, Foundations, Identity, Kubes } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { Env } from './env';

/**
 * One user's IDE on one workspace: a Kubes environ from the IDE image, VS Code as its main process, its working copy on
 * the environ's volume. Browsers reach it through the IDE proxy at `/s/<secret>/`: the secret names the workspace and
 * the user, signed by the server, so the proxy needs no record of its own to find the session behind it.
 */
export namespace IDESession {

    /** VS Code's port in the IDE image. */
    export const PORT = 3000;

    /** The environ's volume: the working copy (`repo/`), its venv and uv's cache. */
    export const DIRECTORY  = '/workspace';
    export const REPOSITORY = DIRECTORY + '/repo';

    /** Clone, venv and `uv sync`: minutes on a cold cache. */
    export const SETUP_TIMEOUT_SECONDS = 5 * 60;

    /** VS Code answering through the session's address, after its pod is ready. */
    export const IDE_READY_TIMEOUT_MS = 60_000;

    /** Reserved for a session, and the most it may use: an editor idles, a preview bursts. */
    export const RESOURCES: Kubes.Spec.Resources = {
        requests: { cpuCores: 0.5, memoryGb: 1 },
        limits:   { cpuCores: 2,   memoryGb: 4 },
    };

    /** `/s/<secret>/…`: the secret is the session's capability, and VS Code's connection token. */
    export const PATH = /^\/s\/([0-9a-f-]{36}-[0-9a-f-]{36}-[0-9a-f]{32})(?:\/|\?|$)/;

    /** What a session's credential carries: the token it acts as its user with, and their git identity. */
    export interface Credentials {
        readonly token: string;
        readonly user:  { readonly name: string; readonly email: string };
    }

    export const getEnvironKey = (workspaceRid: CodeWorkspace.Rid, userRid: Identity.User.Rid): Kubes.Environ.Key =>
        `${getEnvironKeyPrefix(workspaceRid)}${userRid}`;

    /** What every user's session on the workspace starts its key with. */
    export const getEnvironKeyPrefix = (workspaceRid: CodeWorkspace.Rid): string =>
        `ide-session:${workspaceRid}:`;

    /** `<workspace uuid>-<user uuid>-<signature>`: the same session always gets the same one. */
    export const getSecret = (workspaceRid: CodeWorkspace.Rid, userRid: Identity.User.Rid): string =>
        `${Foundations.Rid.unpack(workspaceRid).locator}-${Foundations.Rid.unpack(userRid).locator}-${sign(workspaceRid, userRid)}`;

    /** Whose session a secret is, from a browser's path: null if it isn't one the server signed. */
    export const readSecret = (secret: string): { workspaceRid: CodeWorkspace.Rid; userRid: Identity.User.Rid } | null => {

        const workspaceRid = CodeWorkspace.Rid.safeParse(`ri.code-workspace.main.workspace.${secret.slice(0, 36)}`);
        const userRid      = Identity.User.Rid.safeParse(`ri.identity.main.user.${secret.slice(37, 73)}`);

        if (!workspaceRid.success || !userRid.success)
            return null;

        const expected = Buffer.from(sign(workspaceRid.data, userRid.data));
        const given    = Buffer.from(secret.slice(74));

        if (given.length !== expected.length || !timingSafeEqual(given, expected))
            return null;

        return { workspaceRid: workspaceRid.data, userRid: userRid.data };
    };

    export const getUrl = (secret: string): string =>
        `${Env.IDE_PROXY_URL}/s/${secret}/?tkn=${secret}`;

    /** VS Code as its main process (through the image's init), ready once it listens; asleep after the idle minutes. */
    export const getSpec = (secret: string): Kubes.Spec.Environ => ({
        image:         Env.IDE_IMAGE,
        resources:     RESOURCES,
        directory:     DIRECTORY,
        files:         {},
        env:           { QUARRY_SESSION_SECRET: secret },
        volumes:       {},
        setup:         [],
        idleMinutes:   Env.SESSION_IDLE_MINUTES,
        ports:         [PORT],
        command:       ['tini', '--', 'quarry-session-ide'],
        readinessPort: PORT,
    });

    // The server's signature over whose session it is: keyed by its internal token, which only the server holds.
    const sign = (workspaceRid: CodeWorkspace.Rid, userRid: Identity.User.Rid): string =>
        createHmac('sha256', requireEnv('QUARRY_INTERNAL_TOKEN'))
            .update(`ide-session|${workspaceRid}|${userRid}`)
            .digest('hex')
            .slice(0, 32);
}
