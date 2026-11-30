import { z } from "zod"
import { Dataset } from "../Dataset/Dataset"
import { Resource } from "../Library/Resource"
import { Credential } from "../Keychain/Credential"
import { Source } from "../DataConnection/Source"
import { ModuleFunctionPath } from "./ModuleFunctionPath"

/** Logic that reads input datasets and writes output datasets (docs/design/transforms.md). */
export namespace Transform {

    export const DatasetReference = z.union([Dataset.Rid, Resource.Path])
    export type  DatasetReference = z.infer<typeof DatasetReference>

    // One argument of the transform's function: `backing`, `changelog`.
    export const Parameter = z.string().min(1).brand("CodeWorkspace.Transform.Parameter")
    export type  Parameter = z.infer<typeof Parameter>

    export const Schema = z.object({
        name:    ModuleFunctionPath.Schema,
        inputs:      z.record(Parameter, DatasetReference),
        outputs:     z.record(Parameter, DatasetReference),
        credentials: z.record(Parameter, Credential.Rid).default({}),      // KeychainCredential(...): by RID
        sources:     z.record(Parameter, Source.Rid).default({}),          // Source(...): by RID
    })

    /** The user's code raised. */
    export const Failure = z.object({
        error: z.object({ message: z.string(), traceback: z.string() }),
    })
    export type Failure = z.infer<typeof Failure>

    /** What a pipeline declares. */
    export const Listing = z.union([
        z.object({ transforms: Schema.array() }),
        Failure,
    ])
    export type Listing = z.infer<typeof Listing>
}
export type Transform = z.infer<typeof Transform.Schema>
