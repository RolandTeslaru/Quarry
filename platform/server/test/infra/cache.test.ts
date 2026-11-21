import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CacheService, Cached } from '@quarry/platform-kernel/infra/cache';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';

type Rid = Library.Resource.Rid;

const RID   = 'ri.library.main.folder.00000000-0000-7000-8000-00000000000a' as Rid;
const OTHER = 'ri.library.main.folder.00000000-0000-7000-8000-00000000000b' as Rid;

const PRINCIPAL = { type: 'service', reason: 'cache test' } as unknown as Principal;


// The server's in-memory cache: withCache and invalidate, then @Cached and its place below @SecurityGate.
describe('the cache', () => {

    let cache: CacheService;

    beforeEach(() => {
        cache = new CacheService();
    });

    afterEach(() => {
        vi.useRealTimers();
    });



    it('loads a key once, then answers from the cache', async () => {
        const load = vi.fn(async () => 'value');

        expect(await cache.withCache('key', load)).toBe('value');
        expect(await cache.withCache('key', load)).toBe('value');

        expect(load).toHaveBeenCalledTimes(1);
    });

    it('shares one load between concurrent misses', async () => {
        let resolve!: (value: string) => void;

        const load = vi.fn(() => new Promise<string>(done => resolve = done));

        const first  = cache.withCache('key', load);
        const second = cache.withCache('key', load);

        resolve('value');

        expect(await first).toBe('value');
        expect(await second).toBe('value');
        expect(load).toHaveBeenCalledTimes(1);
    });

    it("doesn't keep a load that failed", async () => {
        const failing = vi.fn(async () => { throw new Error('down'); });
        const working = vi.fn(async () => 'value');

        await expect(cache.withCache('key', failing)).rejects.toThrow('down');

        expect(await cache.withCache('key', working)).toBe('value');
        expect(working).toHaveBeenCalledTimes(1);
    });

    it('loads again once a key is invalidated', async () => {
        const load = vi.fn(async () => 'value');

        await cache.withCache('key', load);
        cache.invalidate('key');
        await cache.withCache('key', load);

        expect(load).toHaveBeenCalledTimes(2);
    });

    it('loads again once an entry expires', async () => {
        vi.useFakeTimers();

        const load = vi.fn(async () => 'value');

        await cache.withCache('key', load, 1_000);

        vi.advanceTimersByTime(999);
        await cache.withCache('key', load, 1_000);

        vi.advanceTimersByTime(1);
        await cache.withCache('key', load, 1_000);

        expect(load).toHaveBeenCalledTimes(2);
    });



    describe('@Cached', () => {

        // A service shaped like a gated one: @SecurityGate reads `gatekeeper`, @Cached reads `cache`.
        const createService = (cache: CacheService) => {

            class Service {

                readonly gatekeeper = { assert: vi.fn(async () => undefined) };
                readonly load       = vi.fn(async (rid: Rid) => `loaded ${rid}`);

                constructor(readonly cache: CacheService) {}

                @SecurityGate('read')
                @Cached((principal: Principal, rid: Rid) => `thing:${rid}`)
                async get(principal: Principal, rid: Rid): Promise<string> {
                    return this.load(rid);
                }
            }

            return new Service(cache);
        };

        it('caches by the key its arguments make', async () => {
            const service = createService(cache);

            await service.get(PRINCIPAL, RID);
            await service.get(PRINCIPAL, RID);
            await service.get(PRINCIPAL, OTHER);

            expect(service.load).toHaveBeenCalledTimes(2);
        });

        it('below @SecurityGate, the gate runs on every call, cache hits included', async () => {
            const service = createService(cache);

            await service.get(PRINCIPAL, RID);
            await service.get(PRINCIPAL, RID);

            expect(service.gatekeeper.assert).toHaveBeenCalledTimes(2);
            expect(service.load).toHaveBeenCalledTimes(1);
        });

        it('a refused gate never reaches the cache', async () => {
            const service = createService(cache);

            service.gatekeeper.assert.mockRejectedValueOnce(new Error('Not allowed'));

            await expect(service.get(PRINCIPAL, RID)).rejects.toThrow('Not allowed');
            expect(service.load).not.toHaveBeenCalled();
        });

        it('above @SecurityGate, refuses to load: a hit would skip the gate', () => {
            const define = () => {

                class Wrong {
                    @Cached((principal: Principal, rid: Rid) => `thing:${rid}`)
                    @SecurityGate('read')
                    async get(principal: Principal, rid: Rid): Promise<string> {
                        return rid;
                    }
                }

                return Wrong;
            };

            expect(define).toThrow(/@Cached on get sits above @SecurityGate/);
        });
    });
});
