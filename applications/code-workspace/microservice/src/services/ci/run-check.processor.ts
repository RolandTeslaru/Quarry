import { Processor } from '@nestjs/bullmq';
import { ConflictException } from '@nestjs/common';
import { CodeWorkspace, Kubernetes } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { KubesService } from '@quarry/kubes-microservice';
import { Env } from '../../domain/env';
import { CodeWorkspaceService } from '../code-workspace/code-workspace.service';

import CI = CodeWorkspace.CI;
import Internal = CI.API.Internal;
import CheckRun = CodeWorkspace.CI.Check.Run;

/** Who keeps check runs' jobs. */
const CODE_WORKSPACE = Principal.SELF('code-workspace');

/** CIService refused a report (409): the run was canceled (a newer push) — stop, quietly. */
class Canceled extends Error {}

/** A step of the run failed — setting up, or one of quarry-ci.yml's: the run ends failed, with why. */
class CheckFailed extends Error {

    constructor(readonly failure: CheckRun.Failure) {
        super(failure.message);
    }
}



// Takes check runs from `code-workspace.run-check` — as many at once as the server has check slots
// (CODE_WORKSPACE_CHECK_SLOTS) — and runs each (docs/design/code-workspaces/checks.md §3) in a Kubes job from the
// IDE image. CIService decides what's scheduled (one at a time per workspace); here they're only run. The job outlives
// the run by nothing: deleted at the end, or ended by Kubernetes once the run's longest possible time has passed.
//
//   takeCheckRun          scheduled → running, with its steps and the pusher's token; null if it isn't scheduled
//   createCheckJob        the job, sized and timed for the run
//   checkOutCommit        the clone at the commit, and its venv
//   runReportedStep       one of quarry-ci.yml's steps, reported as it starts and ends
//   finish                succeeded, its manifest published; or failed, with why
@Processor(CI.Queue.RunCheck.Definition.name, { concurrency: Env.CHECK_SLOTS })
export class RunCheckProcessor extends JobProcessor<typeof CI.Queue.RunCheck.Definition> {

    protected readonly definition = CI.Queue.RunCheck.Definition;

    private readonly log = System.log.withContext('RunCheck');

    constructor(
        private readonly codeWorkspaces: CodeWorkspaceService,
        private readonly kubes:          KubesService,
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

        let job: CI.Check.Job | null = null;

        try {
            job = await this.createCheckJob(run);

            await this.checkOutCommit(job, run);

            // In order: the first to fail ends the run. The publish step's output is the manifest.
            let manifest: unknown = null;

            for (const [index, step] of run.steps.entries()) {
                const outcome = await this.runReportedStep(rid, index, job, step, run.token);

                if (!outcome.ok)
                    throw new CheckFailed({ step: step.name, message: outcome.reason });

                if ('uses' in step)
                    manifest = outcome.result;
            }

            return await this.finish(rid, { status: 'succeeded', manifest });
        }
        catch (error) {
            return await this.endCheckRun(rid, error);
        }
        finally {
            if (job)
                await this.kubes.job.delete(CODE_WORKSPACE, job).catch(() => undefined);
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



    private async createCheckJob(run: Internal.CheckRun.Start.Response): Promise<CI.Check.Job> {

        const { checkRun, steps } = run;

        try {
            const job = await this.kubes.job.create(CODE_WORKSPACE, CI.Check.Job.getSpec(steps, Env.IDE_IMAGE));

            return { ...job, runRid: checkRun.rid };
        }
        catch (error) {
            throw new CheckFailed({ step: 'Set up', message: getMessage(error) });
        }
    }



    // quarry-check-setup, as the pusher: git at the run's commit, and the venv the steps run in.
    private async checkOutCommit(job: CI.Check.Job, run: Internal.CheckRun.Start.Response): Promise<void> {

        const { checkRun, token } = run;

        const setup = await this.kubes.job.exec(CODE_WORKSPACE, job, {
            command:        ['quarry-check-setup'],
            env:            {
                QUARRY_TOKEN:   token,
                QUARRY_GIT_URL: CodeWorkspace.Git.getRepositoryUrl(Env.SESSION_SERVER_URL, checkRun.workspaceRid),
                QUARRY_COMMIT:  checkRun.commit,
            },
            timeoutSeconds: CI.Check.Job.SETUP_TIMEOUT_MINUTES * 60,
        });

        if (setup.exitCode !== 0) {
            const message = getTail(setup.stderr || setup.stdout) || `exit ${setup.exitCode}`;

            throw new CheckFailed({ step: 'Set up', message });
        }
    }



    // Reported running, run, then reported with how it ended and its log.
    private async runReportedStep(rid: CheckRun.Rid, index: number, job: CI.Check.Job, step: CI.Check.Config.Step, token: string): Promise<StepOutcome> {

        const startedAt = new Date();

        await this.report(rid, index, { status: 'running', startedAt });

        const outcome = await this.runStep(job, step, token);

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
    private async runStep(job: CI.Check.Job, step: CI.Check.Config.Step, token: string): Promise<StepOutcome> {
        const uses = 'uses' in step;
        const script = uses
            ? `. .venv/bin/activate && exec ${CI.Check.Job.USES_COMMANDS[step.uses]}`
            : `. .venv/bin/activate && exec 2>&1\n${step.run}`;

        let result: Kubernetes.Pod.Container.Exec.Result;

        try {
            result = await this.kubes.job.exec(CODE_WORKSPACE, job, {
                command:        ['sh', '-c', script],
                env:            { QUARRY_TOKEN: token, QUARRY_SERVER_URL: Env.SESSION_SERVER_URL },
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

/** The last lines of setup's output — enough to say why. */
function getTail(output: string): string {
    return output.trim().split('\n').slice(-20).join('\n');
}

function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
