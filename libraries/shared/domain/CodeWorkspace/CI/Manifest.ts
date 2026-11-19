import { z } from "zod"
import { Transform as TransformD } from "../Transform"
import { Recipe } from "../../Forge/Recipe"

/** What a check run's last step (`uses: quarry/publish-transforms`) reports: the commit's transforms. docs/design/code-workspaces/checks.md. */
export namespace Manifest {

    export const Transform = TransformD.Schema.extend({
        resources:         Recipe.Compute,
        lastRunParameters: TransformD.Parameter.array().default([]),    // the inputs declared Input(last_run=True)
    })
    export type Transform = z.infer<typeof Transform>

    /** What `quarry/publish-transforms` claims the commit's transforms are — the server checks every claim. None is fine: nothing to publish. */
    export const Schema = z.object({
        transforms: Transform.array(),
    }).superRefine((manifest, ctx) => {
        const outputs = manifest.transforms.flatMap((transform) => Object.values(transform.outputs))
        const repeated = outputs.filter((output, index) => outputs.indexOf(output) !== index)

        for (const output of new Set(repeated))
            ctx.addIssue({ code: "custom", path: ["transforms"], message: `Two transforms write ${output}` })
    })
}
export type Manifest = z.infer<typeof Manifest.Schema>
