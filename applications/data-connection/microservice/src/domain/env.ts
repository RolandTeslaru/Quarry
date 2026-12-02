import { Kubes } from '@quarry/shared/domain';

/** Data Connection's settings from the server's environment, read once at startup, with their defaults. */
export namespace Env {

    /** What probes run in (DATA_CONNECTION_PROBE_IMAGE): the runtime image, which has Python, uv and quarry.data_connection. */
    export const PROBE_IMAGE = Kubes.Image.Schema.parse(process.env.DATA_CONNECTION_PROBE_IMAGE ?? 'quarry/code-workspace-runtime:dev');
}
