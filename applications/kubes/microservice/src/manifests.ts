import type * as k8s from '@kubernetes/client-node';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Images, Kubernetes, Kubes } from '@quarry/shared/domain';

import Environ = Kubes.Environ;
import Image   = Kubes.Image;
import Spec    = Kubes.Spec;

/** Every pod's one container: what exec runs in. */
export const CONTAINER = Kubernetes.Pod.Container.Name.parse('main');

/** Marks Kubes' objects, and finds them. */
export const LABELS = {
    managedBy: 'app.kubernetes.io/managed-by',
    owner:     'kubes.quarry/owner',
    kind:      'kubes.quarry/kind',
    name:      'kubes.quarry/name',
} as const;

const MANAGED_BY = 'quarry-kubes';

type Kind = 'environ' | 'job' | 'image-holder';

/** The one DaemonSet whose containers keep Quarry's images in use (scripts/build-images.mjs restarts it by this name). */
export const IMAGE_HOLDER = Kubernetes.DaemonSet.Name.parse('kubes-image-holder');

/** How the image holder's pods are found. */
export const IMAGE_HOLDER_LABELS: Record<string, string> = {
    [LABELS.managedBy]: MANAGED_BY,
    [LABELS.kind]:      'image-holder',
};

/** An environ's own volume, at its directory: what survives it sleeping. */
const WORK_VOLUME      = 'work';
const WORK_VOLUME_SIZE = '10Gi';

/** A shared volume (a cache), made by the first pod mounting it. */
const SHARED_VOLUME_SIZE = '20Gi';



// Kubes' record of it, on its StatefulSet: what it is, what it's made from, being created, and used now.
function getEnvironAnnotations(environ: Environ, spec: Spec.Environ, specHash: string): Record<string, string> {
    return {
        [Environ.ANNOTATIONS.key]:          environ.key,
        [Environ.ANNOTATIONS.specHash]:     specHash,
        [Environ.ANNOTATIONS.state]:        'creating',
        [Environ.ANNOTATIONS.idleMinutes]:  String(spec.idleMinutes),
        [Environ.ANNOTATIONS.lastActiveAt]: new Date().toISOString(),
    };
}



/** What every environ's StatefulSet carries: how the idle sweep finds them. */
export const ENVIRON_LABELS: Record<string, string> = {
    [LABELS.managedBy]: MANAGED_BY,
    [LABELS.kind]:      'environ',
};



// Being created, as it should be: one replica, its own volume made from the claim template. To create, or to apply over
// the one it was.
export function getStatefulSet(environ: Environ, spec: Spec.Environ, specHash: string): k8s.V1StatefulSet {
    return {
        apiVersion: 'apps/v1',
        kind:       'StatefulSet',
        metadata:   {
            name:        environ.name,
            labels:      getLabels(environ.owner, 'environ', environ.name),
            annotations: getEnvironAnnotations(environ, spec, specHash),
        },
        spec: {
            replicas:    1,
            serviceName: environ.name,
            selector:    { matchLabels: { [LABELS.name]: environ.name } },
            template:    getStatefulSetTemplate(environ, spec),
            volumeClaimTemplates: [{
                metadata: { name: WORK_VOLUME },
                spec:     { accessModes: ['ReadWriteOnce'], resources: { requests: { storage: WORK_VOLUME_SIZE } } },
            }],
            persistentVolumeClaimRetentionPolicy: { whenDeleted: 'Delete', whenScaled: 'Retain' },
        },
    };
}



// What its next pod is made from.
function getStatefulSetTemplate(environ: Environ, spec: Spec.Environ): k8s.V1PodTemplateSpec {
    return {
        metadata: { labels: getLabels(environ.owner, 'environ', environ.name) },
        spec:     {
            ...getPodSpec(spec, spec.command ?? getSleep('infinity'), spec.readinessPort),
            volumes: getSharedVolumes(spec),
        },
    };
}



// Its pod: ended once its lifetime has passed, deleted once it ends, never retried. Its directory is scratch.
export function getJob(name: Kubernetes.Job.Name, owner: Kubes.Owner, spec: Spec.Job): k8s.V1Job {

    const seconds = spec.lifetimeMinutes * 60;
    const labels  = getLabels(owner, 'job', name);

    return {
        metadata: { name, labels },
        spec:     {
            backoffLimit:            0,
            activeDeadlineSeconds:   seconds,
            ttlSecondsAfterFinished: 0,
            template: {
                metadata: { labels },
                spec:     {
                    ...getPodSpec(spec, getSleep(String(seconds))),
                    restartPolicy: 'Never',
                    volumes:       [{ name: WORK_VOLUME, emptyDir: {} }, ...getSharedVolumes(spec)],
                },
            },
        },
    };
}



// A pod on every node with a sleeping container per image. Starting them pulls the images there; while they sleep the
// images are in use, so Kubernetes' disk cleanup leaves them.
export function getImageHolder(images: Image[]): k8s.V1DaemonSet {
    return {
        apiVersion: 'apps/v1',
        kind:       'DaemonSet',
        metadata:   { name: IMAGE_HOLDER, labels: IMAGE_HOLDER_LABELS },
        spec:       {
            selector: { matchLabels: IMAGE_HOLDER_LABELS },
            template: {
                metadata: { labels: IMAGE_HOLDER_LABELS },
                spec:     { containers: images.map(getImageHolderContainer) },
            },
        },
    };
}



// Named after its image: `quarry/python-transforms:dev` → `python-transforms`.
function getImageHolderContainer(image: Image): k8s.V1Container {

    const [name] = image.slice(image.lastIndexOf('/') + 1).split(':');

    return {
        name,
        image,
        imagePullPolicy: getImagePullPolicy(image),
        command:         getSleep('infinity'),
        resources:       { requests: { cpu: '1m', memory: '8Mi' } },
        securityContext: {
            allowPrivilegeEscalation: false,
            capabilities:             { drop: ['ALL'] },
        },
    };
}



// A local image is never looked for in a registry: missing, it fails as missing, not as a denied pull from Docker Hub.
function getImagePullPolicy(image: Image): string {
    return Images.isLocal(image) ? 'Never' : 'IfNotPresent';
}



// Its ports, reachable from outside the cluster: on every node, at a port Kubernetes picks. Named as its StatefulSet,
// choosing its pod by the label every environ's pod carries; it outlives the pod, so the address holds across sleep.
export function getNodePortService(environ: Environ, spec: Spec.Environ): k8s.V1Service {
    return {
        metadata: {
            name:   environ.name,
            labels: getLabels(environ.owner, 'environ', environ.name),
        },
        spec: {
            type:     'NodePort',
            selector: { [LABELS.name]: environ.name },
            ports:    spec.ports.map(port => ({
                name:       `port-${port}`,
                port,
                targetPort: port,
            })),
        },
    };
}



// Each shared volume the spec mounts: made by the first pod to mount it, kept after.
export function getSharedVolumeClaims(spec: Spec.Base): k8s.V1PersistentVolumeClaim[] {
    return Object.keys(spec.volumes).map(name => ({
        metadata: { name, labels: { [LABELS.managedBy]: MANAGED_BY } },
        spec:     { accessModes: ['ReadWriteOnce'], resources: { requests: { storage: SHARED_VOLUME_SIZE } } },
    }));
}



// Its StatefulSet's one pod: StatefulSets name theirs `<name>-<ordinal>`.
export function getEnvironPodName(environ: Environ): Kubernetes.Pod.Name {
    return Kubernetes.Pod.Name.parse(`${environ.name}-0`);
}



// Its own volume, as its StatefulSet named it: `<claim template>-<pod>`.
export function getWorkVolumeClaimName(environ: Environ): Kubernetes.PersistentVolumeClaim.Name {
    return Kubernetes.PersistentVolumeClaim.Name.parse(`${WORK_VOLUME}-${getEnvironPodName(environ)}`);
}



function getLabels(owner: Kubes.Owner, kind: Kind, name: string): Record<string, string> {
    return {
        [LABELS.managedBy]: MANAGED_BY,
        [LABELS.owner]:     owner,
        [LABELS.kind]:      kind,
        [LABELS.name]:      name,
    };
}



// Kept alive for execs: `sleep` as its main process, exiting at once when the pod is deleted (sleep alone, as process 1,
// ignores the signal and holds the pod for its grace period).
function getSleep(seconds: string): string[] {
    return ['sh', '-c', `trap 'exit 0' TERM; sleep ${seconds} & wait`];
}



// Its one container, running `command`: ready once it accepts connections on `readinessPort`, if it has one.
function getPodSpec(spec: Spec.Base, command: string[], readinessPort?: number): k8s.V1PodSpec {

    const { image, resources, directory, env, volumes, runAsUser } = spec;

    const mounts: k8s.V1VolumeMount[] = [{ name: WORK_VOLUME, mountPath: directory }];

    for (const [name, mountPath] of Object.entries(volumes))
        mounts.push({ name, mountPath });

    return {
        containers: [{
            name:            CONTAINER,
            image,
            imagePullPolicy: getImagePullPolicy(image),
            command,
            readinessProbe:  readinessPort ? { tcpSocket: { port: readinessPort }, periodSeconds: 1 } : undefined,
            workingDir:      directory,
            env:             Object.entries(env).map(([name, value]) => ({ name, value })),
            resources:       { requests: getQuantities(resources.requests), limits: getQuantities(resources.limits) },
            volumeMounts:    mounts,
            securityContext: {
                runAsUser,
                allowPrivilegeEscalation: false,
                capabilities:             { drop: ['ALL'], add: ['SETUID', 'SETGID'] },
            },
        }],
    };
}



function getSharedVolumes(spec: Spec.Base): k8s.V1Volume[] {
    return Object.keys(spec.volumes).map(name => ({
        name,
        persistentVolumeClaim: { claimName: name },
    }));
}



function getQuantities(compute: Spec.Compute): Record<string, string> {
    return {
        cpu:    String(compute.cpuCores),
        memory: `${Math.round(compute.memoryGb * 1024)}Mi`,
    };
}



// The calling service: what scopes its environs' keys, and labels everything it keeps.
export function getOwner(principal: Principal.Service): Kubes.Owner {
    return Kubes.Owner.parse(principal.reason);
}
