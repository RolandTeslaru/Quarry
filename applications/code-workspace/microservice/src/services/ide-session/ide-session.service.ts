import * as http from 'node:http';
import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { CodeWorkspace, Kubernetes, Kubes } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { KubesService } from '@quarry/kubes-microservice';
import { Env } from '../../domain/env';
import { IDESession } from '../../domain/ide-session';

import Environ = Kubes.Environ;
import Exec    = Kubernetes.Exec;

const CODE_WORKSPACE = Principal.SELF('code-workspace');

/** How often a used session tells Kubes so: the idle sweep only needs to know it was used lately. */
const TOUCH_INTERVAL_MS = 60_000;

type Address = Environ.Address;



// IDE sessions: each user's VS Code on a workspace, a Kubes environ (IDESession) — made on the first open, woken on the
// next, asleep after its idle minutes. Every open hands it a fresh credential (the clone, git, the Quarry extension).
// Browsers reach it through the IDE proxy (IDEProxy), which asks here where a path's session is.
//
//   open                   the session, running and set up: its IDE's URL
//   restart                a new pod for it (a rebuilt image, a wedged editor), its working copy kept: its IDE's URL
//   getSessionCredentials  a token acting as its user through the session, and their git identity
//   getAddress, touch      the IDE proxy's: where a secret's session is, and that it's being used
@Injectable()
export class IDESessionService {

    private readonly log = System.log.withContext('CodeWorkspace.IDESession');



    // Each session's address, by secret: it stays the same while the session sleeps and wakes.
    private readonly addresses: Record<string, Address> = {};



    private readonly touchedAt: Record<string, number> = {};



    public constructor(
        private readonly gatekeeper: GatekeeperService,          // @SecurityGate's
        private readonly identity:   IdentityService,
        private readonly kubes:      KubesService,
    ) {}



    @RequireUserPrincipal('Only users have sessions')
    @SecurityGate('read')
    public async open(principal: Principal.User, rid: CodeWorkspace.Rid): Promise<string> {

        const secret     = IDESession.getSecret(rid, principal.userRid);
        const spec       = IDESession.getSpec(secret);
        const environKey = IDESession.getEnvironKey(rid, principal.userRid);

        const environ = await this.kubes.environs.ensure(CODE_WORKSPACE, environKey, spec);

        return this.setUp(principal, rid, environ, secret);
    }



    @RequireUserPrincipal('Only users have sessions')
    @SecurityGate('read')
    public async restart(principal: Principal.User, rid: CodeWorkspace.Rid): Promise<string> {

        const secret = IDESession.getSecret(rid, principal.userRid);
        const key    = IDESession.getEnvironKey(rid, principal.userRid);

        const environ = await this.kubes.environs.ensure(CODE_WORKSPACE, key, IDESession.getSpec(secret));

        await this.kubes.environs.restart(CODE_WORKSPACE, environ);

        return this.setUp(principal, rid, environ, secret);
    }



    @RequireUserPrincipal('Only users have sessions')
    @SecurityGate('write')
    public async exec(
        principal: Principal.User,
        rid:       CodeWorkspace.Rid,
        request:   Exec.Request,
    ): Promise<Exec.Result> {

        const key     = IDESession.getEnvironKey(rid, principal.userRid);
        const environ = this.kubes.environs.get(CODE_WORKSPACE, key);

        return this.kubes.environs.exec(CODE_WORKSPACE, environ, request);
    }



    // The user may still read the workspace: a token that acts as them for a few hours.
    @SecurityGate('read')
    public async getSessionCredentials(
        principal: Principal.Delegate,
        rid:       CodeWorkspace.Rid,
    ): Promise<IDESession.Credentials> {

        const user = await this.identity.getUser(principal, principal.userRid);

        return {
            token: await this.identity.mintUserToken(principal.userRid, principal.via),
            user:  { name: user.displayName, email: user.email },
        };
    }



    // Where a browser path's session is: null if its secret isn't one the server signed, or it was never opened.
    public async getAddress(secret: string): Promise<Address | null> {

        const session = IDESession.readSecret(secret);

        if (!session)
            return null;

        const key     = IDESession.getEnvironKey(session.workspaceRid, session.userRid);
        const environ = this.kubes.environs.get(CODE_WORKSPACE, key);

        this.touch(secret);

        try {
            this.addresses[secret] ??= await this.kubes.environs.getAddress(CODE_WORKSPACE, environ, IDESession.PORT);

            return this.addresses[secret];
        }
        catch (error) {
            if (error instanceof NotFoundException)
                return null;

            throw error;
        }
    }



    // It's being used: told to Kubes at most once a minute, so the idle sweep leaves it running.
    public touch(secret: string): void {

        const session = IDESession.readSecret(secret);

        if (!session || Date.now() - (this.touchedAt[secret] ?? 0) < TOUCH_INTERVAL_MS)
            return;

        this.touchedAt[secret] = Date.now();

        const key     = IDESession.getEnvironKey(session.workspaceRid, session.userRid);
        const environ = this.kubes.environs.get(CODE_WORKSPACE, key);

        this.kubes.environs.touch(CODE_WORKSPACE, environ).catch((error: unknown) => {
            this.log.warning('Touching a session failed', { environ: environ.name, error: getMessage(error) });
        });
    }



    // Its address may have changed (its environ made again): looked up again on the next request.
    public forget(secret: string): void {
        delete this.addresses[secret];
    }



    // Every user's session on the workspace, with what's on its volume: a purged workspace's. None left is fine.
    public async deleteAll(rid: CodeWorkspace.Rid): Promise<void> {

        await this.kubes.environs.deleteMany(CODE_WORKSPACE, IDESession.getEnvironKeyPrefix(rid));

        for (const secret of Object.keys(this.addresses)) {
            if (IDESession.readSecret(secret)?.workspaceRid !== rid)
                continue;

            this.forget(secret);

            delete this.touchedAt[secret];
        }
    }



    // Running: VS Code answering through its address, then a fresh credential handed in and its working copy synced.
    private async setUp(
        principal: Principal.User,
        rid:       CodeWorkspace.Rid,
        environ:   Environ,
        secret:    string,
    ): Promise<string> {

        this.forget(secret);

        const address = (await this.getAddress(secret))!;

        await waitForIde(address, secret);

        const delegate    = Principal.delegate(principal.userRid, `code-workspace-session:${rid}`);
        const credentials = await this.getSessionCredentials(delegate, rid);

        const setup = await this.kubes.environs.exec(CODE_WORKSPACE, environ, {
            command:        ['quarry-session-setup'],
            env:            {
                QUARRY_TOKEN:         credentials.token,
                QUARRY_WORKSPACE_RID: rid,
                QUARRY_GIT_URL:       CodeWorkspace.Git.getRepositoryUrl(Env.SESSION_SERVER_URL, rid),
                QUARRY_SERVER_URL:    Env.SESSION_SERVER_URL,
                QUARRY_APP_URL:       Env.APP_URL,
                QUARRY_USER_NAME:     credentials.user.name,
                QUARRY_USER_EMAIL:    credentials.user.email,
            },
            timeoutSeconds: IDESession.SETUP_TIMEOUT_SECONDS,
        });

        if (setup.exitCode !== 0) {
            const reason = setup.stderr.trim() || `exit ${setup.exitCode}`;

            throw new InternalServerErrorException(`Setting up the session failed: ${reason}`);
        }

        this.log.info('Session opened', { workspaceRid: rid, userRid: principal.userRid, environ: environ.name });

        return IDESession.getUrl(secret);
    }
}



// Until VS Code answers on the session's path through its address — any HTTP answer will do. A new connection each try:
// a pod just made or woken isn't the one an old connection went to.
async function waitForIde(address: Address, secret: string): Promise<void> {

    const deadline = Date.now() + IDESession.IDE_READY_TIMEOUT_MS;

    while (Date.now() < deadline) {
        if (await answers(address, `/s/${secret}/`))
            return;

        await new Promise(resolve => setTimeout(resolve, 250));
    }

    throw new InternalServerErrorException("The session's IDE didn't start");
}



function answers(address: Address, path: string): Promise<boolean> {
    return new Promise(resolve => {
        http.get({ host: address.host, port: address.port, path, agent: false }, response => {
            response.resume();
            resolve(true);
        }).on('error', () => resolve(false));
    });
}



function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
