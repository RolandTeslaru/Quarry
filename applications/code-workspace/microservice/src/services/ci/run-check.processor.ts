import { Processor } from '@nestjs/bullmq';
import { ConflictException } from '@nestjs/common';
import { CodeWorkspace, OSEnvironment } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OSEnvironmentService } from '@quarry/os-environment-microservice';
import { CodeWorkspaceService } from '../code-workspace/code-workspace.service';

import CI = CodeWorkspace.CI;
import Internal = CI.API.Internal;
import CheckRun = CodeWorkspace.CI.CheckRun;
import Environ = OSEnvironment.Environ;

/** Check runs at once on this server; the rest wait in the queue. */
const SLOTS = Number(process.env.CODE_WORKSPACE_CHECK_SLOTS ?? 2);

/** Who keeps check runs' environs. */
const CODE_WORKSPACE = Principal.SELF('code-workspace');

/** The IDE image: Python, uv, git, quarry.transforms and quarry-check-setup. */
const IMAGE = OSEnvironment.Image.Schema.parse(process.env.CODE_WORKSPACE_IDE_IMAGE ?? 'quarry/code-workspace-ide:dev');

/** The server as the environ reaches it — for the clone, and the steps' calls. */
const SERVER_URL = (process.env.CODE_WORKSPACE_SESSION_SERVER_URL ?? 'http://host.docker.internal:4000').replace(/\/$/, '');

const COMPUTE: Environ.Compute = { cpuCores: 2, memoryGb: 4 };

/** The image's user. */
const USER = 'quarry';

/** Where the checkout is, in the environ (quarry-check-setup). */
const REPOSITORY = '/workspace/repo';

/** Clone and venv; `uv sync` is a step of the file's. */
const SETUP_TIMEOUT_MINUTES = 10;

/** What `uses:` runs: stdout is its result (the manifest), stderr its log. */
const USES_COMMANDS: Record<CI.Check.Uses, string> = {
    'quarry/publish-transforms': 'python -m quarry.transforms.manifest',
};

/** CIService refused a report (409): the run was canceled (a newer push) — stop, quietly. */
class Canceled extends Error {}

/** A step of the run failed — setting up, or one of quarry-ci.yml's: the run ends failed, with why. */
class CheckFailed extends Error {

    constructor(readonly failure: CheckRun.Failure) {
        super(failure.message);
    }
}



// Takes check runs from `code-workspace.run-check` — as many at once as the server has check slots
// (CODE_WORKSPACE_CHECK_SLOTS) — and runs each (docs/design/code-workspaces/checks.md §3) in an ephemeral environ
// from the IDE image. CIService decides what's scheduled (one at a time per workspace); here they're only run. The
// environ outlives the run by nothing: removed at the end, or by Docker once the run's longest possible time has passed.
//
//   takeCheckRun          scheduled → running, with its steps and the pusher's token; null if it isn't scheduled
//   createCheckEnviron    the environ, sized and timed for the run
//   checkOutCommit        the clone at the commit, and its venv
//   runSteps              quarry-ci.yml's steps in order, each reported as it starts and ends: the manifest back
//   finish                succeeded, its manifest published; or failed, with why
@Processor(CI.Queue.RunCheck.Definition.name, { concurrency: SLOTS })
export class RunCheckProcessor extends JobProcessor<typeof CI.Queue.RunCheck.Definition> {

    protected readonly definition = CI.Queue.RunCheck.Definition;

    private readonly log = System.log.withContext('RunCheck');

    constructor(
        private readonly codeWorkspaces: CodeWorkspaceService,
        private readonly osEnvironments: OSEnvironmentService,
    ) {
        super();
    }



    protected async handle(message: CI.Queue.RunCheck.Job): Promise<CI.Queue.RunCheck.Result> {
        return { status: await this.runCheck(message.checkRunRid) };
    }



    // `skipped` if it wasn't scheduled any more, or was canceled meanwhile.
    private async runCheck(rid: CheckRun.Rid): Promise<CI.Queue.RunCheck.Result['status']> {

        const run = await this.takeCheckRun(rid);

        if (!run)
            return 'skipped';

        let environ: Environ.Ephemeral | null = null;

        try {
            environ = await this.createCheckEnviron(run);

            await this.checkOutCommit(environ, run);

            const manifest = await this.runSteps(environ, run);

            return await this.finish(rid, { status: 'succeeded', manifest });
        }
        catch (error) {
            return await this.endCheckRun(rid, error);
        }
        finally {
            if (environ)
                await this.osEnvironments.removeEphemeralEnviron(CODE_WORKSPACE, environ).catch(() => undefined);
        }
    }



    private async takeCheckRun(rid: CheckRun.Rid): Promise<Internal.CheckRun.Start.Response | null> {

        try {
            const run = await this.codeWorkspaces.ci.start(rid);

            this.log.info(`Running ${rid}: ${run.checkRun.branch} at ${run.checkRun.commit.slice(0, 7)}`, {
                workspace: run.checkRun.workspaceRid,
                steps:     run.steps.length,
            });

            return run;
        }
        catch (error) {
            if (!(error instanceof ConflictException))
                throw error;

            this.log.info(`Skipped ${rid}: not scheduled`);

            return null;
        }
    }



    private async createCheckEnviron(run: Internal.CheckRun.Start.Response): Promise<Environ.Ephemeral> {

        try {
            return await this.osEnvironments.createEphemeralEnviron(CODE_WORKSPACE, getEnvironSpec(run.steps));
        }
        catch (error) {
            throw new CheckFailed({ step: 'Set up', message: getMessage(error) });
        }
    }



    // quarry-check-setup, as the pusher: git at the run's commit, and the venv the steps run in.
    private async checkOutCommit(environ: Environ.Ephemeral, run: Internal.CheckRun.Start.Response): Promise<void> {

        const { checkRun, token } = run;

        const setup = await this.osEnvironments.execInEphemeralEnviron(CODE_WORKSPACE, environ, {
            command:        ['quarry-check-setup'],
            env:            {
                QUARRY_TOKEN:   token,
                QUARRY_GIT_URL: CodeWorkspace.Git.getRepositoryUrl(SERVER_URL, checkRun.workspaceRid),
                QUARRY_COMMIT:  checkRun.commit,
            },
            timeoutSeconds: SETUP_TIMEOUT_MINUTES * 60,
        });

        if (setup.exitCode !== 0) {
            const message = getTail(setup.stderr || setup.stdout) || `exit ${setup.exitCode}`;

            throw new CheckFailed({ step: 'Set up', message });
        }
    }



    // The first to fail ends the run. The publish step's output is the manifest.
    private async runSteps(environ: Environ.Ephemeral, run: Internal.CheckRun.Start.Response): Promise<unknown> {

        const { checkRun, steps, token } = run;

        let manifest: unknown = null;

        for (const [index, step] of steps.entries()) {
            const outcome = await this.runReportedStep(checkRun.rid, index, environ, step, token);

            if (!outcome.ok)
                throw new CheckFailed({ step: step.name, message: outcome.reason });

            if ('uses' in step)
                manifest = outcome.result;
        }

        return manifest;
    }



    // Reported running, run, then reported with how it ended and its log.
    private async runReportedStep(rid: CheckRun.Rid, index: number, environ: Environ.Ephemeral, step: CI.Check.Config.Step, token: string): Promise<StepOutcome> {

        const startedAt = new Date();

        await this.report(rid, index, { status: 'running', startedAt });

        const outcome = await this.runStep(environ, step, token);

        await this.report(rid, index, {
            status:     outcome.ok ? 'succeeded' : 'failed',
            exitCode:   outcome.exitCode,
            startedAt,
            finishedAt: new Date(),
            log:        outcome.log,
        });

        return outcome;
    }



    /** One step: `run` in sh (stderr merged), `uses` as Quarry's command (stdout its JSON result). */
    private async runStep(environ: Environ.Ephemeral, step: CI.Check.Config.Step, token: string): Promise<StepOutcome> {
        const uses = 'uses' in step;
        const script = uses
            ? `. .venv/bin/activate && exec ${USES_COMMANDS[step.uses]}`
            : `. .venv/bin/activate && exec 2>&1\n${step.run}`;

        let result: Environ.Exec.Result;

        try {
            result = await this.osEnvironments.execInEphemeralEnviron(CODE_WORKSPACE, environ, {
                command:        ['sh', '-c', script],
                env:            { QUARRY_TOKEN: token, QUARRY_SERVER_URL: SERVER_URL },
                timeoutSeconds: step.timeoutMinutes * 60,
            });
        }
        catch (error) {
            return { ok: false, exitCode: null, log: '', reason: `Couldn't run: ${getMessage(error)}`, result: null };
        }

        const log = uses ? result.stderr : result.stdout;

        if (result.exitCode !== 0)
            return { ok: false, exitCode: result.exitCode, log, reason: `Exited with ${result.exitCode}`, result: null };

        if (!uses)
            return { ok: true, exitCode: 0, log, reason: '', result: null };

        try {
            return { ok: true, exitCode: 0, log, reason: '', result: JSON.parse(result.stdout) };
        }
        catch {
            return { ok: false, exitCode: 0, log: `${log}\n${result.stdout}`, reason: "Didn't print a manifest (JSON on stdout)", result: null };
        }
    }



    // Canceled: stopped quietly. A failed step: the run failed, with why. Anything else is the runner's own failure,
    // recorded on the run, then thrown.
    private async endCheckRun(rid: CheckRun.Rid, error: unknown): Promise<CI.Queue.RunCheck.Result['status']> {

        if (error instanceof Canceled) {
            this.log.info(`Stopped ${rid}: canceled`);

            return 'skipped';
        }

        if (error instanceof CheckFailed)
            return this.finish(rid, { status: 'failed', failure: error.failure });

        await this.finish(rid, { status: 'failed', failure: { step: 'Runner', message: getMessage(error) } }).catch(() => undefined);

        throw error;
    }



    private async report(rid: CheckRun.Rid, index: number, step: Internal.CheckRun.Step.Input): Promise<void> {
        await this.toCI(() => this.codeWorkspaces.ci.reportStep(rid, index, Internal.CheckRun.Step.Request.parse(step)));
    }



    // Canceled meanwhile: `skipped`.
    private async finish(rid: CheckRun.Rid, outcome: Internal.CheckRun.Finish.Input): Promise<CI.Queue.RunCheck.Result['status']> {

        try {
            await this.toCI(() => this.codeWorkspaces.ci.finish(rid, Internal.CheckRun.Finish.Request.parse(outcome)));
        }
        catch (error) {
            if (!(error instanceof Canceled))
                throw error;

            this.log.info(`Stopped ${rid}: canceled`);

            return 'skipped';
        }

        if (outcome.status === 'failed')
            this.log.info(`Finished ${rid}: failed`, { failure: outcome.failure });
        else
            this.log.info(`Finished ${rid}: succeeded`);

        return outcome.status;
    }



    private async toCI(request: () => Promise<unknown>): Promise<void> {
        try {
            await request();
        }
        catch (error) {
            if (error instanceof ConflictException)
                throw new Canceled();

            throw error;
        }
    }
}

interface StepOutcome {
    readonly ok:       boolean;
    readonly exitCode: number | null;
    readonly log:      string;
    /** Why it failed — the run's failure message. */
    readonly reason:   string;
    /** A `uses` step's parsed stdout. */
    readonly result:   unknown;
}

/** Lives as long as the run could: its setup and every step at their timeouts, and a few minutes more. */
function getEnvironSpec(steps: CI.Check.Config.Step[]): Environ.Ephemeral.Spec {
    let lifetimeMinutes = SETUP_TIMEOUT_MINUTES + 5;

    for (const step of steps)
        lifetimeMinutes += step.timeoutMinutes;

    return {
        image:     IMAGE,
        compute:   COMPUTE,
        user:      USER,
        directory: REPOSITORY,
        files:     {},
        env:       {},
        volumes:   {},
        setup:     [],
        lifetimeMinutes,
    };
}

/** The last lines of setup's output — enough to say why. */
function getTail(output: string): string {
    return output.trim().split('\n').slice(-20).join('\n');
}

function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
