import { execFile, spawn } from 'node:child_process';
import { Injectable } from '@nestjs/common';

/** Most docker commands answer at once; pulling an image may take minutes. */
const DEFAULT_TIMEOUT_MS = 60_000;

/** Large enough for a probe's preview (a thousand rows as JSON). */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export interface RunOptions {
    readonly name:     string;
    readonly image:    string;
    readonly labels:   Record<string, string>;
    readonly user:     string;
    readonly workdir:  string;
    readonly cpus:     number;
    readonly memoryMb: number;
    /** Passed by name only: the values reach docker through its own environment, never its argument list. */
    readonly env:      Record<string, string>;
    readonly volumes:  Record<string, string>;
    /** Instead of the image's entrypoint: kept alive for execs. */
    readonly command:  string[];
    /** Removed by Docker once `command` exits. */
    readonly removeOnExit?: boolean;
}

export interface ExecOptions {
    readonly user?:      string;
    readonly env?:       Record<string, string>;
    readonly stdin?:     string | null;
    readonly timeoutMs?: number;
}

export interface ExecResult {
    readonly exitCode: number;
    readonly stdout:   string;
    readonly stderr:   string;
}



// The `docker` CLI on this machine, as a node needs it. Fails with docker's own message.
@Injectable()
export class DockerDriver {



    // The image's entrypoint replaced by `command`; `--init` so a stop doesn't wait out the timeout.
    public async run(options: RunOptions): Promise<void> {

        const { name, image, labels, user, workdir, cpus, memoryMb, env, volumes, command, removeOnExit } = options;

        const args = ['run', '--detach', '--init', '--name', name, '--user', user, '--workdir', workdir];

        if (removeOnExit)
            args.push('--rm');

        for (const [key, value] of Object.entries(labels))
            args.push('--label', `${key}=${value}`);

        for (const key of Object.keys(env))
            args.push('--env', key);

        for (const [volume, target] of Object.entries(volumes))
            args.push('--volume', `${volume}:${target}`);

        args.push('--add-host', 'host.docker.internal:host-gateway');      // the server, as containers reach it
        args.push('--cpus', String(cpus), '--memory', `${memoryMb}m`);
        args.push('--entrypoint', command[0], image, ...command.slice(1));

        await this.command(args, { env, timeoutMs: 10 * 60_000 });
    }



    // New limits, running or stopped. Swap stays at twice the memory, as `run` leaves it: lowering memory below the
    // old swap would otherwise be refused.
    public async update(name: string, cpus: number, memoryMb: number): Promise<void> {
        await this.command([
            'update',
            '--cpus',        String(cpus),
            '--memory',      `${memoryMb}m`,
            '--memory-swap', `${memoryMb * 2}m`,
            name,
        ]);
    }



    public async start(name: string): Promise<void> {
        await this.command(['start', name]);
    }



    public async stop(name: string): Promise<void> {
        await this.command(['stop', name]);
    }



    // Gone, whether it was running or not, or never existed.
    public async remove(name: string): Promise<void> {
        await this.command(['rm', '--force', name]);
    }



    // A host folder's contents into the container's folder.
    public async copyInto(name: string, source: string, target: string): Promise<void> {
        await this.command(['cp', `${source}/.`, `${name}:${target}`]);
    }



    // A non-zero exit is a result, not an error: only docker itself failing (timed out, no such container) throws.
    public exec(name: string, command: string[], options: ExecOptions = {}): Promise<ExecResult> {

        const { user, env = {}, stdin = null, timeoutMs = DEFAULT_TIMEOUT_MS } = options;

        const args = ['exec', '--interactive'];

        if (user)
            args.push('--user', user);

        for (const key of Object.keys(env))
            args.push('--env', key);

        args.push(name, ...command);

        return new Promise((resolve, reject) => {
            const child = spawn('docker', args, { env: { ...process.env, ...env } });

            const stdout: Buffer[] = [];
            const stderr: Buffer[] = [];

            const timer = setTimeout(() => {
                child.kill('SIGKILL');
                reject(new Error(`docker exec: timed out after ${timeoutMs / 1000} s`));
            }, timeoutMs);

            child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
            child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));

            child.on('error', (error) => {
                clearTimeout(timer);
                reject(error);
            });

            child.on('close', (code) => {
                clearTimeout(timer);

                resolve({
                    exitCode: code ?? 1,
                    stdout:   Buffer.concat(stdout).toString('utf8'),
                    stderr:   Buffer.concat(stderr).toString('utf8'),
                });
            });

            child.stdin.end(stdin ?? '');
        });
    }



    private command(args: string[], options: { env?: Record<string, string>; timeoutMs?: number } = {}): Promise<string> {
        return new Promise((resolve, reject) => {
            execFile('docker', args, {
                env:       { ...process.env, ...options.env },
                timeout:   options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
                maxBuffer: MAX_OUTPUT_BYTES,
            }, (error, stdout, stderr) => {
                if (error)
                    return reject(new Error(`docker ${args[0]}: ${stderr.trim() || error.message}`));

                resolve(stdout.trim());
            });
        });
    }
}
