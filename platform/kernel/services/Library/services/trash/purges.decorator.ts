import { SetMetadata } from '@nestjs/common';
import type { Library } from '@quarry/shared/domain';

export const PURGES_METADATA = Symbol('quarry.purges');

/**
 * One resource type's own rows and storage, never its Library row. One per type, safe to run twice, private:
 *
 *   @Purges('lineage-exploration')
 *   private async purge(rid: LineageExplorer.Exploration.Rid): Promise<void> { … }
 */
export function Purges(type: Library.Resource.Type) {
    // `never`: each handler takes its own type's RID.
    return <M extends (rid: never) => Promise<void>>(
        target:     object,
        key:        string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void => {
        SetMetadata(PURGES_METADATA, type)(target, key, descriptor);
    };
}
