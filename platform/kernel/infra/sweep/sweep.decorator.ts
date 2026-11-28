import { SetMetadata } from '@nestjs/common';
import type { Foundations } from '@quarry/shared/domain';

// The definition a method sweeps for, read by SweepService.
export const SWEEP_METADATA = Symbol('quarry.sweep');

/**
 * Marks a service's method as the sweep for `definition`: SweepService runs it on every tick, one at a time. It takes
 * no arguments and returns what the run did, as the definition's result. Nothing to import or register beyond this:
 *
 *   @Sweep(Catalog.Sweep.Transactions.Definition)
 *   public async sweepTransactions(): Promise<Catalog.Sweep.Transactions.Result> { … }
 */
export function Sweep<S extends Foundations.Sweep.Definition>(definition: S) {
    return <M extends () => Promise<Foundations.Sweep.ResultOf<S>>>(
        target:     object,
        key:        string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void => {
        SetMetadata(SWEEP_METADATA, definition)(target, key, descriptor);
    };
}
