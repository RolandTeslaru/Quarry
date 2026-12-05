import { SetMetadata } from '@nestjs/common';
import type { Forge, Kubes } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';

// The runtime type a method runs the jobs of, or adds to the pods of, read by RunJobProcessor.
export const FORGE_JOB_RUNNER_METADATA = Symbol('quarry.forge.job-runner');
export const FORGE_JOB_SPEC_METADATA   = Symbol('quarry.forge.job-spec');

// How an attempt ended, as its runner says: Forge finishes the job with it.
export type ForgeJobOutcome = Pick<Forge.Job.Outcome, 'status' | 'failure'>;

export type ForgeJobRun = (claim: Forge.Job.Claim, principal: Principal.User, kubesJob: Kubes.Job) => Promise<ForgeJobOutcome>;

// What a runner adds to the Kubes job Forge makes for an attempt: files written into its directory, setup run once
// before the runner gets it, and environment for both. Forge keeps the rest: the image, resources, lifetime, cache.
export type ForgeJobSpecAddition = Partial<Pick<Kubes.Spec.Job, 'files' | 'setup' | 'env'>>;

export type ForgeJobSpecGetter = (claim: Forge.Job.Claim, principal: Principal.User) => Promise<ForgeJobSpecAddition>;

/**
 * Marks a service's method as the runner of one runtime type's jobs. RunJobProcessor claims the attempt, creates its
 * Kubes job and hands both over, with the principal the job acts as (its build's starter, scoped to the job); the
 * method does whatever the job needs through execs, and says how it ended. Forge renews the lease meanwhile, then
 * deletes the Kubes job and finishes the attempt. Nothing to register beyond this:
 *
 *   @ForgeJobRunner('code-workspace')
 *   public async handle(claim: Forge.Job.Claim, principal: Principal.User, kubesJob: Kubes.Job): Promise<ForgeJobOutcome> { … }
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



/**
 * Marks a service's method as what one runtime type's jobs add to their Kubes job, before it's created: the runner's
 * code and its setup, say. Called with the claim and the job's principal; without one, a runner gets Forge's spec as
 * it is.
 *
 *   @ForgeJobSpec('data-connection')
 *   public async getJobSpec(claim: Forge.Job.Claim, principal: Principal.User): Promise<ForgeJobSpecAddition> { … }
 */
export function ForgeJobSpec(type: Forge.Runtime.Config['type']) {
    return <M extends ForgeJobSpecGetter>(
        target:     object,
        key:        string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void => {
        SetMetadata(FORGE_JOB_SPEC_METADATA, type)(target, key, descriptor);
    };
}
