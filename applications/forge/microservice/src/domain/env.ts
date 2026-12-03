import { Images } from '@quarry/shared/domain';

/** Forge's settings from the server's environment, read once at startup, with their defaults. */
export namespace Env {

    /** Jobs run at once on this server (FORGE_JOB_SLOTS); the rest wait in the queue. */
    export const JOB_SLOTS = Number(process.env.FORGE_JOB_SLOTS ?? 2);

    /** The runtime images' tag (QUARRY_IMAGE_TAG): the server's release, so the two always match. */
    export const IMAGE_TAG = process.env.QUARRY_IMAGE_TAG ?? Images.DEFAULT_TAG;
}
