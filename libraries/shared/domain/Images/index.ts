import { Kubes } from "../Kubes"
import * as CodeWorkspaceIDEMod from "./CodeWorkspaceIDE"
import * as PythonTransformsMod from "./PythonTransforms"

/**
 * Quarry's images, each with what using it takes: its name, layout, processes' environment and instructions. Built
 * from images/<name> (npm run build:<name>), all with one tag: the server's release (QUARRY_IMAGE_TAG).
 */
export namespace Images {
    export import CodeWorkspaceIDE = CodeWorkspaceIDEMod.CodeWorkspaceIDE
    export import PythonTransforms = PythonTransformsMod.PythonTransforms

    /** What `npm run build:*` tags locally. */
    export const DEFAULT_TAG = "dev"

    export const getImage = (name: string, tag: string): Kubes.Image =>
        Kubes.Image.Schema.parse(`${name}:${tag}`)

    /** Every image a server at this tag runs. */
    export const getAll = (tag: string): Kubes.Image[] => [
        getImage(CodeWorkspaceIDE.NAME, tag),
        getImage(PythonTransforms.NAME, tag),
    ]

    /** Built on the cluster's own Docker: no registry has it, so it can't be pulled. */
    export const isLocal = (image: Kubes.Image): boolean =>
        image.endsWith(`:${DEFAULT_TAG}`)
}
