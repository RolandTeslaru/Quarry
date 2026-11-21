import { Injectable } from '@nestjs/common';
import { isGated } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';

// How long an entry lives unless invalidated first. Invalidation keeps it right; the TTL only bounds what a change
// nobody invalidates (a trashed resource) can cost.
const DEFAULT_TTL_MS = 5 * 60_000;

// Entries at most: past it, expired ones are swept, then the oldest go.
const MAX_ENTRIES = 10_000;

type Entry = {
    value:     Promise<unknown>
    expiresAt: number
};


/**
 * The server's in-memory cache, by key. Keys are defined in the domain, each saying who invalidates it
 * (`Holocron.Cache.…`). One server for now, so invalidating a key reaches every copy there is; several would need it in
 * Redis instead.
 *
 *   withCache   the value under a key, loaded on a miss and shared while it lives: concurrent misses wait for the same
 *               load, and a load that fails isn't kept.
 *   invalidate  the key dropped, so the next read loads again.
 *   @Cached     a method's result under the key its arguments make.
 */
@Injectable()
export class CacheService {

    private readonly entries = new Map<string, Entry>();



    public async withCache<T>(key: string, load: () => Promise<T>, ttlMs = DEFAULT_TTL_MS): Promise<T> {

        const hit = this.entries.get(key);

        if (hit && hit.expiresAt > Date.now())
            return hit.value as Promise<T>;

        const value = load();

        this.makeRoom();
        this.entries.set(key, { value, expiresAt: Date.now() + ttlMs });

        // A failed load isn't kept, unless a newer one has replaced it meanwhile.
        value.catch(() => {
            if (this.entries.get(key)?.value === value)
                this.entries.delete(key);
        });

        return value;
    }



    public invalidate(key: string): void {
        this.entries.delete(key);
    }



    // Expired entries first; a live one goes only if that freed nothing, oldest first.
    private makeRoom(): void {

        if (this.entries.size < MAX_ENTRIES)
            return;

        const now = Date.now();

        for (const [key, entry] of this.entries)
            if (entry.expiresAt <= now)
                this.entries.delete(key);

        if (this.entries.size < MAX_ENTRIES)
            return;

        const [oldest] = this.entries.keys();

        this.entries.delete(oldest);
    }
}



// A method's result cached under the key its arguments make, for every caller. The class injects CacheService as
// `cache`. A caller that should decide for itself calls withCache instead.
//
// Below @SecurityGate, never above it: above, a cache hit would return before the gate runs, so whoever filled the
// cache would answer for everyone after. Decorators apply bottom-up, so a gated method here means the order is wrong,
// and the class refuses to load.
export function Cached<A extends unknown[]>(getKey: (...args: A) => string, ttlMs?: number) {

    return function <R>(
        _target:    object,
        key:        string | symbol,
        descriptor: TypedPropertyDescriptor<(...args: A) => Promise<R>>,
    ): void {

        const original = descriptor.value as (...args: A) => Promise<R>;

        if (isGated(original))
            throw new Error(`@Cached on ${String(key)} sits above @SecurityGate: put it below, so the gate runs first`);

        descriptor.value = function (this: { cache: CacheService }, ...args: A) {
            return this.cache.withCache(getKey(...args), () => original.apply(this, args), ttlMs);
        } as (...args: A) => Promise<R>;
    };
}
