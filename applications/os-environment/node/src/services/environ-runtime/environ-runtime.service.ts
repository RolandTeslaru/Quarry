import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { OSEnvironment } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { DockerDriver } from '../../drivers/docker-driver';

import Environ = OSEnvironment.Environ;

type ExecRequest = z.output<typeof Environ.Exec.Request>;

type Spec = Environ.Stable.Spec | Environ.Ephemeral.Spec;

/** Labels every environ's container: how its RID is read back, and how a node finds its own. */
const ENVIRON_LABEL = 'quarry.os-environment.environ';

/** A setup step (an environment's install) may take minutes the first time. */
const SETUP_TIMEOUT_MS = 10 * 60_000;



// This node's environs, as Docker containers named after their RIDs. The service keeps their state; the node only
// does what it's told, and knows nothing of what runs inside.
@Injectable()
export class EnvironRuntimeService {

    private readonly log = System.log.withContext('EnvironRuntime');

    constructor(
        private readonly docker: DockerDriver,
    ) {}



    // Kept alive for execs until stopped or removed.
    public async createStable(rid: Environ.Rid, spec: Environ.Stable.Spec): Promise<void> {

        await this.createContainer(rid, spec, {
            command:      ['sleep', 'infinity'],
            removeOnExit: false,
        });

        this.log.info('Environ created', { rid, image: spec.image });
    }



    // Its lifetime is its main process: when the sleep ends, Docker stops and removes it, whoever forgot it.
    public async createEphemeral(rid: Environ.Rid, spec: Environ.Ephemeral.Spec): Promise<void> {

        await this.createContainer(rid, spec, {
            command:      ['sleep', String(spec.lifetimeMinutes * 60)],
            removeOnExit: true,
        });

        this.log.info('Ephemeral environ created', { rid, image: spec.image, lifetimeMinutes: spec.lifetimeMinutes });
    }



    public async updateCompute(rid: Environ.Rid, compute: Environ.Compute): Promise<void> {

        const name = Environ.getContainerName(rid);

        await this.docker.update(name, compute.cpuCores, Environ.getMemoryMb(compute));
    }



    public async start(rid: Environ.Rid): Promise<void> {
        await this.docker.start(Environ.getContainerName(rid));
    }



    public async stop(rid: Environ.Rid): Promise<void> {
        await this.docker.stop(Environ.getContainerName(rid));
    }



    public async remove(rid: Environ.Rid): Promise<void> {
        await this.docker.remove(Environ.getContainerName(rid));
    }



    public async exec(rid: Environ.Rid, request: ExecRequest): Promise<Environ.Exec.Result> {

        const { command, stdin, env, timeoutSeconds } = request;

        return this.docker.exec(Environ.getContainerName(rid), command, {
            env,
            stdin,
            timeoutMs: timeoutSeconds * 1000,
        });
    }



    // From nothing: a container left by a failed attempt is removed first. Fails, and removes it, if a setup step does.
    private async createContainer(rid: Environ.Rid, spec: Spec, main: { command: string[]; removeOnExit: boolean }): Promise<void> {

        const name = Environ.getContainerName(rid);

        await this.docker.remove(name);

        await this.docker.run({
            name,
            image:        spec.image,
            labels:       { [ENVIRON_LABEL]: rid },
            user:         spec.user,
            workdir:      spec.directory,
            cpus:         spec.compute.cpuCores,
            memoryMb:     Environ.getMemoryMb(spec.compute),
            env:          spec.env,
            volumes:      spec.volumes,
            command:      main.command,
            removeOnExit: main.removeOnExit,
        });

        try {
            await this.writeFiles(name, spec);
            await this.runSetup(name, spec);
        }
        catch (error) {
            await this.docker.remove(name);

            throw error;
        }
    }



    // Written into a scratch folder on this machine, copied in, then handed to the container's user: docker cp leaves
    // them root's.
    private async writeFiles(name: string, spec: Spec): Promise<void> {

        const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'quarry-environ-'));

        try {
            for (const [file, contents] of Object.entries(spec.files)) {
                const target = path.join(scratch, file);

                await fs.mkdir(path.dirname(target), { recursive: true });
                await fs.writeFile(target, contents);
            }

            await this.docker.copyInto(name, scratch, spec.directory);
        }
        finally {
            await fs.rm(scratch, { recursive: true, force: true });
        }

        await this.runStep(name, ['chown', '-R', `${spec.user}:`, spec.directory], 'root');
    }



    private async runSetup(name: string, spec: Spec): Promise<void> {
        for (const command of spec.setup)
            await this.runStep(name, command);
    }



    private async runStep(name: string, command: string[], user?: string): Promise<void> {

        const result = await this.docker.exec(name, command, {
            user,
            timeoutMs: SETUP_TIMEOUT_MS,
        });

        if (result.exitCode !== 0)
            throw new Error(`${command.join(' ')} exited ${result.exitCode}: ${result.stderr.trim().slice(-2000)}`);
    }
}

