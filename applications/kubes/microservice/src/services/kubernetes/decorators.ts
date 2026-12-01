import * as k8s from '@kubernetes/client-node';

/**
 * For a method calling Kubernetes' API: an answer with this HTTP status is a result, not an error, and the method returns
 * `value` instead of throwing. Any other failure is thrown as it was.
 *
 *   @OnHttpStatus(404, null)        get: no such object
 *   @OnHttpStatus(404, undefined)   delete: gone already
 *   @OnHttpStatus(409, null)        create: one by that name exists already
 */
export function OnHttpStatus<V>(status: number, value: V) {
    return function (_target: object, _key: string | symbol, descriptor: PropertyDescriptor): void {

        const original = descriptor.value as (this: unknown, ...args: unknown[]) => Promise<unknown>;

        descriptor.value = async function (this: unknown, ...args: unknown[]) {
            try {
                return await original.apply(this, args);
            }
            catch (error) {
                if (error instanceof k8s.ApiException && error.code === status)
                    return value;

                throw error;
            }
        };
    };
}
