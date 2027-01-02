import { PassThrough } from 'node:stream';
import * as k8s from '@kubernetes/client-node';
import { Kubernetes } from '@quarry/shared/domain';
import { Env } from '../../domain/env';

import Pod = Kubernetes.Pod;



export function getKubeConfig(): k8s.KubeConfig {

    const config = new k8s.KubeConfig();

    config.loadFromDefault();

    if (Env.CONTEXT)
        config.setCurrentContext(Env.CONTEXT);

    return config;
}



export function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}



// As the API takes it: an object with all of these labels.
export function getLabelSelector(labels: Record<string, string>): string {
    return Object.entries(labels)
        .map(([key, value]) => `${key}=${value}`)
        .join(',');
}



export function isReady(pod: k8s.V1Pod): boolean {
    return pod.status?.conditions?.some(condition => condition.type === 'Ready' && condition.status === 'True') ?? false;
}



export function getStuckReason(pod: k8s.V1Pod): string | null {

    if (pod.status?.phase === 'Failed')
        return pod.status.message ?? pod.status.reason ?? 'failed';

    for (const container of pod.status?.containerStatuses ?? []) {
        const waiting = container.state?.waiting;

        if (waiting?.reason && Pod.STUCK_REASONS.has(waiting.reason))
            return `${waiting.reason}: ${waiting.message ?? ''}`.trim();
    }

    return null;
}



// Success: 0. A non-zero exit: its code. Anything else is exec failing, not the command.
export function getExitCode(status: k8s.V1Status): number | null {

    if (status.status === 'Success')
        return 0;

    if (status.reason !== 'NonZeroExitCode')
        return null;

    const cause = status.details?.causes?.find(c => c.reason === 'ExitCode');

    return cause?.message ? Number(cause.message) : null;
}



export function collect(maxBytes = Infinity) {

    const stream = new PassThrough();
    const chunks: Buffer[] = [];

    let size = 0;

    // Keep draining the stream after the limit so the process can finish.
    stream.on('data', (chunk: Buffer) => {
        const remaining = maxBytes - size;

        if (remaining > 0)
            chunks.push(chunk.subarray(0, remaining));

        size += chunk.length;
    });

    return {
        stream,
        get truncated() { return size > maxBytes; },
        text: () => Buffer.concat(chunks).toString('utf8'),
    };
}



export function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}
