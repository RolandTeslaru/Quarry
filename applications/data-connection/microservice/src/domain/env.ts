import { Images } from '@quarry/shared/domain';

/** Data Connection's settings from the server's environment, read once at startup, with their defaults. */
export namespace Env {

    /** The images' tag (QUARRY_IMAGE_TAG): the server's release. */
    export const IMAGE_TAG = process.env.QUARRY_IMAGE_TAG ?? Images.DEFAULT_TAG;

    /** What probes run in: the Python transforms image, which has uv and quarry.data_connection. */
    export const PROBE_IMAGE = Images.getImage(Images.PythonTransforms.NAME, IMAGE_TAG);
}
