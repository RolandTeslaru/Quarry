import { Kubernetes } from '@quarry/shared/domain';

/** Kubes' settings from the server's environment, read once at startup, with their defaults. */
export namespace Env {

    /** Where every Kubes object lives (KUBES_NAMESPACE). */
    export const NAMESPACE = process.env.KUBES_NAMESPACE ?? Kubernetes.DEFAULT_NAMESPACE;

    /** The kubeconfig's context (KUBES_CONTEXT); its current one if unset (Docker Desktop's: `docker-desktop`). */
    export const CONTEXT = process.env.KUBES_CONTEXT;

    /** Where the nodes' ports are reached from this server (KUBES_NODE_HOST). */
    export const NODE_HOST = process.env.KUBES_NODE_HOST ?? Kubernetes.DEFAULT_NODE_HOST;
}
