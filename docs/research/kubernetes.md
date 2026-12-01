# Kubernetes, concept by concept

_2026-12-01. What Kubernetes is made of, from the machines up, with Quarry's Kubes app as the running example where it
uses a concept. Kubes' own code: `applications/kubes/microservice/` and `libraries/shared/domain/Kubes/`. Numbers marked
**[measured]** are from Docker Desktop's Kubernetes (1.34, one node) on the dev Mac, 2026-12-01._

## 1. The one idea: desired state, reconciled

You never tell Kubernetes *do this*. You give it an object saying *this should exist* — "a Job running this image with
2 CPUs" — and it stores it. Then **controllers**, loops running forever, compare what should exist with what does and
act on the difference: start a pod, restart a crashed one, delete what's no longer wanted. Everything below is either an
object you declare, or a controller that makes it true.

So a Kubes stable pod that sleeps isn't "stopped": its StatefulSet is changed to want 0 replicas, and the StatefulSet
controller deletes the pod to match. Waking it changes it back to 1, and the controller creates one.

## 2. The machines: control plane and nodes

| Part | Where | What it does |
| --- | --- | --- |
| **API server** (`kube-apiserver`) | control plane | The only front door: every client — `kubectl`, controllers, Kubes' `KubernetesService` — reads and writes objects through its HTTPS API (port 6443). Authenticates, authorizes, validates. |
| **etcd** | control plane | The database of every object. Only the API server talks to it. (k3s can use SQLite instead.) |
| **Scheduler** (`kube-scheduler`) | control plane | Picks a node for each new pod: one with enough free requested CPU and memory, matching its rules (§5). Leaves it **Pending** if none fits. |
| **Controller manager** | control plane | The built-in controllers in one process: Deployment, ReplicaSet, StatefulSet, Job, node lifecycle, garbage collection… |
| **kubelet** | every node | The node agent: registers the node, reports its capacity and health, starts and stops the pods placed on it, runs their probes, serves their logs and exec. |
| **Container runtime** | every node | Actually runs containers (containerd, CRI-O; Docker Desktop's Kubernetes uses Docker's own). |
| **kube-proxy** | every node | Programs the node's networking so Services (§6) reach their pods. |
| **Add-ons** | as pods | DNS (CoreDNS), the pod network (a CNI plugin), metrics-server, ingress controllers, the storage provisioner. They run as ordinary pods, mostly in `kube-system`. |

Docker Desktop's single node is both control plane and worker. k3s packs the whole control plane into one process
(`k3s server`) and a node into another (`k3s agent`).

## 3. Objects and the API

Every object has the same four parts:

```yaml
apiVersion: batch/v1            # its API group and version
kind: Job
metadata:                       # identity and bookkeeping
  name: kubes-e-89018c31fd12ac2e
  namespace: quarry
  labels: { kubes.quarry/owner: data-connection }
spec: { … }                     # what you want
status: { … }                   # what is: written by controllers, never by you
```

- **API groups.** Kinds are grouped, each with its own path and client class:
  core `v1` (`/api/v1`: Pod, Service, PersistentVolumeClaim, Namespace, ConfigMap, Secret, Node),
  `apps/v1` (Deployment, StatefulSet, DaemonSet, ReplicaSet), `batch/v1` (Job, CronJob),
  `networking.k8s.io` (Ingress, NetworkPolicy), `rbac.authorization.k8s.io`, `storage.k8s.io`, `autoscaling`, `policy`.
  Kubes' `KubernetesService` holds three clients: `CoreV1Api`, `AppsV1Api`, `BatchV1Api`.
- **Names** are unique per kind per namespace: lowercase letters, digits and `-`, at most 63 for most (Kubes'
  `Pod.Name`). Some get a generated suffix: a Job's pod is `<job>-<5 random>`.
- **Namespaces** are folders: most objects live in one; names are unique inside it; permissions and quotas can be set per
  namespace; deleting one deletes everything in it. Kubes' pods live in `quarry`; Kubernetes' own in `kube-system`.
  Some kinds are cluster-wide: Node, Namespace, PersistentVolume, ClusterRole, StorageClass.
- **Labels** are short key–value tags you **select** by (`kubes.quarry/kind=stable`, `job-name=…`). Controllers find
  their pods by label selector; so does `kubectl get pods -l …`. Values: at most 63 characters, a restricted alphabet —
  why Kubes keeps a key like `postgres:1` in an annotation, not a label.
- **Annotations** are free-form key–value data, not selectable, up to 256 KB per object: notes for tools. Kubes keeps a
  stable pod's whole record in its StatefulSet's annotations (`kubes.quarry/state`, `spec-hash`, `last-active-at`).
- **Owner references and garbage collection.** A pod created by a Job points at the Job as its owner; deleting the Job
  deletes the pod (`propagationPolicy: Background` deletes the dependents after it).
- **Finalizers** hold an object in "deleting" until some controller has cleaned up after it (a volume detached, say).
- **resourceVersion: optimistic concurrency.** Every object carries a version that changes on every write; a write
  that names an old one fails with 409 Conflict. Kubes claims a stable pod for rematerializing that way: only the
  request whose `resourceVersion` still matches gets to set `state: creating`.
- **Watch.** Any list can be watched: a long-lived stream of added / modified / deleted events — how controllers,
  and `kubectl get -w`, follow changes without polling. (Kubes polls for now.)
- **Patch types.** JSON merge patch (send the fields to change), strategic merge patch (knows how to merge lists of
  containers by name), JSON patch (a list of operations), server-side apply.

## 4. Workloads: what runs

### Pod

The smallest thing Kubernetes runs: **one or more containers** that share a network address and volumes, always placed
together on one node.

- **Containers** — usually one; a **sidecar** is a helper beside the main one (a log shipper, a proxy).
- **Init containers** run to completion, in order, before the main ones start (migrations, fetching files).
- **Phase**: `Pending` (not placed yet, or pulling its image) → `Running` → `Succeeded` / `Failed`. **Conditions** add
  detail: `PodScheduled`, `Initialized`, `ContainersReady`, `Ready`. Kubes waits for `Ready` before an exec.
- **restartPolicy**: `Always` (the default), `OnFailure`, `Never` (a Job's pods).
- **Probes**: a **liveness** probe failing restarts the container; a **readiness** probe failing takes it out of its
  Services' traffic; a **startup** probe holds off the other two while a slow app starts.
- **Termination**: on delete, each container's process 1 gets `SIGTERM`, then `SIGKILL` after
  `terminationGracePeriodSeconds` (30 by default). A bare `sleep` as process 1 ignores `SIGTERM`, so deleting it takes
  the full 30 s — why Kubes' pods run `sh -c "trap 'exit 0' TERM; sleep … & wait"`.
- **Pods are disposable.** A pod is never moved or restarted elsewhere: it's replaced by a new one, with a new name
  (unless a StatefulSet keeps the name) and an empty filesystem (unless on a persistent volume). Nothing like
  `docker stop` / `docker start` exists.

You rarely create pods directly. You create a **controller** that creates them:

| Controller | Group | For | Its pods |
| --- | --- | --- | --- |
| **ReplicaSet** | apps | keeping N identical pods | Interchangeable, random names. Almost never used directly: Deployments create them. |
| **Deployment** | apps | stateless services (web servers, APIs) | Rolling updates: a new ReplicaSet brought up as the old one is brought down; rollbacks. |
| **StatefulSet** | apps | databases, anything with an identity | **Stable names** (`<name>-0`, `-1`…), **a persistent volume each** (from `volumeClaimTemplates`, reattached to the pod of the same name), ordered start and stop. **Kubes' stable pods**: one replica; sleeping = 0 replicas, its volume kept. |
| **DaemonSet** | apps | one pod on every node | Node agents: log collectors, monitoring, the network plugin. |
| **Job** | batch | work that finishes | Runs pods until enough succeed. `backoffLimit` (retries), `activeDeadlineSeconds` (a hard time limit), `ttlSecondsAfterFinished` (deleted once done), `parallelism` / `completions`. **Kubes' ephemeral pods**: no retries, a lifetime, deleted when they end. |
| **CronJob** | batch | Jobs on a schedule | Creates a Job per cron tick. |

**[measured]** Starting a pod: ~0.9 s from creating it to `Ready`; the kubelet then takes ~1.3 s to report a finished
container (it checks about once a second); a Job's controller adds ~1 s more to mark it complete. A plain
`docker run --rm` takes ~0.26 s. Exec into a running pod: ~0.09 s (Docker: ~0.06 s).

## 5. Resources and scheduling

- **Requests and limits** (Kubes' `Spec.Resources`). A container's **request** is what the scheduler reserves for it
  on a node; its **limit** is the most it may use. CPU is in cores (`"0.5"`, `500m`), memory in bytes (`512Mi`, `1Gi`).
  - Over its **memory limit**, a container is killed (`OOMKilled`) — memory can't be taken back.
  - Over its **CPU limit**, it's throttled — slowed, never killed.
  - A small request with a higher limit **overcommits**: ten idle pods requesting 128 Mi each reserve 1.25 Gi between
    them, while each may burst to its limit when busy.
- **QoS classes**, from requests and limits: **Guaranteed** (requests = limits, all set), **Burstable** (some set),
  **BestEffort** (none). Under memory pressure a node evicts BestEffort first, Guaranteed last.
- **Allocatable**: a node's capacity minus what's reserved for the system. **[measured]** Docker Desktop's node: 12 CPUs,
  ~7.6 GiB.
- **Pending**: a pod whose requests fit no node waits, unscheduled, until room frees up — the queue for capacity comes
  free.
- **Choosing nodes**: `nodeSelector` (only nodes with a label), **node affinity** (required or preferred rules),
  **pod affinity / anti-affinity** (near or away from other pods), **topology spread** (spread across zones or nodes),
  **taints and tolerations** (a node repels pods unless they tolerate its taint — how GPU nodes keep ordinary pods off).
- **Priority and preemption**: a **PriorityClass** ranks pods; when a high-priority pod can't fit, the scheduler evicts
  lower-priority ones to make room.
- **Quotas**: a **ResourceQuota** caps a namespace's total requests, limits or object counts; a **LimitRange** sets
  defaults and bounds per container.
- **Devices**: GPUs and other hardware through **device plugins** — a pod asks for `nvidia.com/gpu: 1` and lands only
  on a node that has one free.
- **In-place resize**: newer versions can change a running pod's CPU and memory without restarting it.

## 6. Networking

- **Every pod gets its own IP**, reachable from every other pod by default. The **CNI plugin** (Flannel, Calico,
  Cilium…) builds that pod network across nodes.
- **Services** give a set of pods (chosen by label selector) one stable address, since pods come and go:
  - **ClusterIP** (default): a virtual IP inside the cluster, load-balanced across its ready pods.
  - **NodePort**: also a port on every node.
  - **LoadBalancer**: also an external load balancer, from the cloud provider (or MetalLB on bare metal).
  - **Headless** (`clusterIP: None`): no virtual IP, DNS returns the pods themselves — StatefulSets use one for
    stable per-pod names (`db-0.db.namespace.svc`).
  - **ExternalName**: a DNS alias to something outside.
- **EndpointSlices** list a Service's ready pod addresses; **kube-proxy** routes to them.
- **DNS**: every Service is `<service>.<namespace>.svc.cluster.local`. From Docker Desktop's pods,
  `host.docker.internal` also reaches the Mac.
- **Ingress** routes outside HTTP(S) traffic by host and path to Services, through an ingress controller (NGINX,
  Traefik). **Gateway API** is its newer, richer successor.
- **NetworkPolicy** restricts which pods may talk to which (enforced by the CNI plugin). Without one, everything can
  reach everything — namespaces don't isolate traffic by themselves.

## 7. Storage

- **Volumes** live as long as their pod: **emptyDir** (scratch, deleted with the pod — Kubes' ephemeral pods' working
  directory), **hostPath** (a node's folder), **configMap** / **secret** (their data as files), **projected** (several in
  one directory).
- **PersistentVolume (PV)**: a piece of real storage — a disk, a network share — cluster-wide.
- **PersistentVolumeClaim (PVC)**: a namespaced request for storage ("10 Gi, read-write by one node"). A pod mounts the
  claim; the claim is bound to a volume. Kubes' shared caches are PVCs; a stable pod's directory is a PVC made from its
  StatefulSet's template (`work-<statefulset>-0`).
- **StorageClass and dynamic provisioning**: a claim names a class, and that class's provisioner creates a volume for it
  on the spot. Docker Desktop's default class, `hostpath`, makes folders in its VM.
- **Access modes**: `ReadWriteOnce` (one node at a time), `ReadOnlyMany`, `ReadWriteMany` (many nodes — needs network
  storage), `ReadWriteOncePod`.
- **Reclaim policy**: when the claim is deleted, its volume is **Deleted** or **Retained**.
- **CSI**: the plugin interface storage vendors implement.

## 8. Configuration

- **ConfigMap**: non-secret settings, as environment variables or mounted files.
- **Secret**: the same for passwords and tokens — **base64, not encrypted** by default in etcd (encryption at rest has
  to be turned on), but kept off disk on nodes and behind separate permissions.
- **Environment variables** set in the pod spec, or from ConfigMaps, Secrets, or the pod's own fields (the **Downward
  API**: its name, namespace, labels, resources).
- **Exec has no environment option**: Kubes passes an exec's env as `env KEY=value command…`, which puts the values in
  the exec request.

## 9. Security

- **Authentication**: who is calling — client certificates (kubeconfig's admin user, kubelets'), bearer tokens
  (ServiceAccounts'), OpenID Connect (people, through an identity provider).
- **Nodes' identity**: a joining node uses a short-lived join token once, then gets a client certificate from the
  cluster's own authority (`system:node:<name>`), renewed automatically. A kubelet may only touch its own Node and its
  own pods.
- **RBAC — authorization**: a **Role** (in one namespace) or **ClusterRole** (everywhere) lists verbs on kinds
  ("create, get, delete pods, jobs, statefulsets"); a **RoleBinding** / **ClusterRoleBinding** grants it to users,
  groups or ServiceAccounts. Quarry's server should get a Role limited to the `quarry` namespace, not the admin
  kubeconfig.
- **ServiceAccounts**: identities for software. Each pod runs as one, with its token mounted, if it calls the API.
- **Admission control**: checks and rewrites on every write after authorization — built-in plugins (quotas, defaults,
  **Pod Security Admission** enforcing the *privileged / baseline / restricted* profiles per namespace) and your own
  **webhooks**.
- **securityContext**: per pod or container — `runAsUser` / `runAsNonRoot` (by numeric id), `capabilities`
  (Kubes drops all but `SETUID` and `SETGID`), `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem`, seccomp.
  Without `runAsUser`, a container runs its image's user — root, for Quarry's runtime image.
- **Isolation**: containers share the node's kernel. Running strangers' code needs a stronger sandbox — gVisor, Kata
  Containers, Firecracker microVMs — through a **RuntimeClass**.

## 10. Operating it

- **Rollouts**: a Deployment replaces pods gradually (`maxSurge`, `maxUnavailable`), pausing on failed readiness;
  `kubectl rollout undo` goes back.
- **Autoscaling**: **HPA** adds or removes replicas by CPU, memory or custom metrics; **VPA** adjusts requests;
  **Cluster Autoscaler** / **Karpenter** add or remove nodes in a cloud; **KEDA** scales on events, down to zero.
- **Disruptions**: `kubectl cordon` (no new pods on a node), `kubectl drain` (move its pods off for maintenance);
  a **PodDisruptionBudget** says how many of an app's pods may be down at once.
- **Observing**: **events** (`kubectl get events`: why a pod is Pending, failed to pull, was killed), **logs** (a
  container's stdout and stderr, kept on its node, followable — they survive whoever was reading them),
  **metrics-server** (`kubectl top`), Prometheus and Grafana for more.
- **Debugging**: `kubectl exec` (a process in a container), `kubectl port-forward` (a local port to a pod),
  `kubectl debug` (an **ephemeral container** added to a running pod).
- **Upgrades**: control plane first, then nodes one by one (drained, upgraded, back). Minor versions come about three a
  year.

## 11. Extending it

- **CustomResourceDefinitions (CRDs)**: your own kinds — a `PostgresCluster`, a `Certificate` — stored and served like
  built-in ones.
- **Operators**: a CRD plus a controller that reconciles it, encoding how to run something (a database's failover,
  backups, upgrades). Kubes, written as one, would be a `QuarryPod` kind and a controller.
- **Admission webhooks**: your own validation or defaults on every write.
- **Packaging**: **Helm** (templated charts of manifests, with values), **Kustomize** (patches layered over a base).
- **GitOps**: **Argo CD**, **Flux** — the cluster kept in sync with manifests in a git repository.

## 12. Where it runs

| | What | Fits |
| --- | --- | --- |
| **Docker Desktop** | One node, in Docker's VM, sharing Docker's images | Development on the Mac — Kubes' cluster today |
| **OrbStack**, **Rancher Desktop** | The same idea | A lighter Mac alternative |
| **kind**, **k3d** | Nodes as Docker containers | CI, throwaway clusters; nested, so images must be imported |
| **minikube** | A VM or container per cluster | Learning |
| **k3s** | Lightweight, one binary each for server and agent; SQLite or etcd | Small servers, edge, a home cluster: overlord as control plane |
| **EKS**, **GKE**, **AKS** | Managed by AWS, Google, Microsoft | Production in a cloud |

## 13. kubectl, the essentials

```sh
kubectl config get-contexts                           # which clusters this machine knows; * is current
kubectl get nodes -o wide                             # the machines, their versions and runtimes
kubectl -n quarry get pods,jobs,statefulsets,pvc      # what's in a namespace
kubectl -n quarry get pods -l kubes.quarry/kind=stable    # by label
kubectl -n quarry describe pod <name>                 # everything about one, with its events
kubectl -n quarry logs -f <pod>                       # follow its output
kubectl -n quarry exec -it <pod> -- sh                # a shell in it
kubectl -n quarry get statefulset <name> -o yaml      # the object as stored, annotations included
kubectl -n quarry scale statefulset <name> --replicas=0
kubectl get events -A --sort-by=.lastTimestamp        # what just happened, everywhere
kubectl top pods -A                                   # usage (needs metrics-server)
kubectl apply -f manifest.yaml / kubectl delete -f …  # declare, undeclare
```

## 14. How Kubes maps onto it

| Kubes | Kubernetes |
| --- | --- |
| a stable pod (`Kubes.Pod.Stable`) | a **StatefulSet** with one replica, named from its owner and key (`kubes-s-<hash>`); its pod `<statefulSetName>-0` |
| its directory, kept while asleep | the StatefulSet's **volumeClaimTemplate** `work`, a PVC reattached on wake |
| asleep / awake | `replicas: 0` / `1` |
| its record (key, spec hash, state, last activity) | the StatefulSet's **annotations** — no table |
| rematerializing | claim (resourceVersion), scale to 0, delete the PVC, new pod template, scale to 1 |
| an ephemeral pod (`Kubes.Pod.Ephemeral`) | a **Job**: `backoffLimit: 0`, `activeDeadlineSeconds` = its lifetime, `ttlSecondsAfterFinished: 0` |
| `Spec.Resources` | container **requests** and **limits** |
| `Spec.volumes` (shared caches) | **PVCs**, created by the first pod to mount them |
| its files | written through **exec** (`cat > file`), as Kubernetes has no copy |
| exec | the API's exec stream (WebSocket): stdin, stdout, stderr, exit code |
| which pods are Kubes' | **labels** `app.kubernetes.io/managed-by=quarry-kubes`, `kubes.quarry/owner`, `kind`, `pod` |
| where | namespace **`quarry`** (`KUBES_NAMESPACE`), on the kubeconfig's context (`KUBES_CONTEXT`) |
