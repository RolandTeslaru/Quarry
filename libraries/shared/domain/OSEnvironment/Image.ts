import { z } from "zod"

/** What an environ runs, as its driver pulls it: `quarry/code-workspace-runtime:0.4.0`, a registry first if it isn't local (`ghcr.io/…`). */
export namespace Image {

    export const Schema = z.string()
        .regex(/^[a-z0-9][a-z0-9._/:@-]*$/, "Not an image reference")
        .brand("OSEnvironment.Image")
}
export type Image = z.infer<typeof Image.Schema>
