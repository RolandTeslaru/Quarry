import { Kubernetes, Kubes } from '@quarry/shared/domain';
import { CONTAINER, getSharedVolumeClaims } from './manifests';
import type { KubernetesService } from './services/kubernetes/kubernetes.service';

import Pod  = Kubernetes.Pod;
import Spec = Kubes.Spec;

// A fresh pod, environ's or job's, made from its spec: its shared volumes, its files, its setup.



// Each made by the first pod to mount it: an existing one is kept as it is.
export async function ensureSharedVolumes(kubernetes: KubernetesService, spec: Spec.Base): Promise<void> {
    for (const claim of getSharedVolumeClaims(spec))
        await kubernetes.persistentVolumeClaim.create(claim);
}



// Each written through exec, its folders made first: Kubernetes has no copy, and exec passes stdin through whole.
export async function writeSpecFiles(kubernetes: KubernetesService, podName: Pod.Name, spec: Spec.Base): Promise<void> {
    for (const [path, contents] of Object.entries(spec.files)) {
        const result = await kubernetes.pod.exec(podName, CONTAINER, {
            command:        ['sh', '-c', 'mkdir -p "$(dirname "$1")" && cat > "$1"', 'sh', path],
            stdin:          contents,
            env:            {},
            timeoutSeconds: Kubernetes.Exec.DEFAULT_TIMEOUT_SECONDS,
        });

        if (result.exitCode !== 0)
            throw new Error(`Writing ${path} exited ${result.exitCode}: ${result.stderr.trim().slice(-2000)}`);
    }
}



export async function runSetup(kubernetes: KubernetesService, podName: Pod.Name, spec: Spec.Base): Promise<void> {
    for (const command of spec.setup) {
        const result = await kubernetes.pod.exec(podName, CONTAINER, {
            command,
            stdin:          null,
            env:            {},
            timeoutSeconds: Spec.SETUP_TIMEOUT_SECONDS,
        });

        if (result.exitCode !== 0)
            throw new Error(`${command.join(' ')} exited ${result.exitCode}: ${result.stderr.trim().slice(-2000)}`);
    }
}
