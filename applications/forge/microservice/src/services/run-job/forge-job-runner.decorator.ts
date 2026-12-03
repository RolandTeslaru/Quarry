import { SetMetadata } from '@nestjs/common';
import type { Forge, Kubes, Stdio } from '@quarry/shared/domain';

// The runtime type a method runs the jobs of, read by RunJobProcessor.
export const FORGE_JOB_RUNNER_METADATA = Symbol('quarry.forge.job-runner');

// How an attempt ended, as its runner says: Forge finishes the job with it.
export type ForgeJobOutcome = Stdio.Payload<Forge.Runtime.Run.Response>;

export type ForgeJobRun = (claim: Forge.Job.Claim, kubesJob: Kubes.Job) => Promise<ForgeJobOutcome>;

/**
 * Marks a service's method as the runner of one runtime type's jobs. RunJobProcessor claims the attempt, creates its
 * Kubes job and hands both over; the method does whatever the job needs through execs, and says how it ended. Forge
 * renews the lease meanwhile, then deletes the Kubes job and finishes the attempt. Nothing to register beyond this:
 *
 *   @ForgeJobRunner('code-workspace')
 *   public async handle(claim: Forge.Job.Claim, kubesJob: Kubes.Job): Promise<ForgeJobOutcome> { … }
 */
export function ForgeJobRunner(type: Forge.Runtime.Config['type']) {
    return <M extends ForgeJobRun>(
        target:     object,
        key:        string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void => {
        SetMetadata(FORGE_JOB_RUNNER_METADATA, type)(target, key, descriptor);
    };
}
