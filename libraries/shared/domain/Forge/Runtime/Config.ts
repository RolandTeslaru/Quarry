import { z } from "zod"
import { Dataset } from "../../Dataset/Dataset"
import { Sync } from "../../DataConnection/Sync"
import { Source } from "../../DataConnection/Source"
import { Workspace } from "../../CodeWorkspace/Workspace"
import { Git } from "../../CodeWorkspace/Git"
import { ModuleFunctionPath } from "../../CodeWorkspace/ModuleFunctionPath"
import { Transform } from "../../CodeWorkspace/Transform"
import { Credential } from "../../Keychain/Credential"
import { ObjectType } from "../../Ontology/ObjectType"
import { Property } from "../../Ontology/Property"

// Which runtime runs a recipe, and what that runtime needs: one per kind of producer.
export namespace Config {

    // A Code Workspace's transform, at the commit its check published.
    export const CodeWorkspace = z.object({
        type:              z.literal("code-workspace"),
        workspaceRid:      Workspace.Rid,
        commit:            Git.Commit,
        transform:         ModuleFunctionPath.Schema,
        inputMapping:      z.record(Transform.Parameter, Dataset.Rid),     // each input parameter → the dataset it reads
        outputMapping:     z.record(Transform.Parameter, Dataset.Rid),     // each output parameter → the dataset it writes
        lastRunParameters: Transform.Parameter.array().default([]),        // the inputs also read as the last run read them (Input(last_run=True))
        credentialMapping: z.record(Transform.Parameter, Credential.Rid).default({}),   // each credential parameter → the credential its values come from
        sourceMapping:     z.record(Transform.Parameter, Source.Rid).default({}),       // each source parameter → the source Data Connection reveals
    })
    export type CodeWorkspace = z.infer<typeof CodeWorkspace>

    // A sync: its source's connector template, run with its config.
    export const DataConnection = z.object({
        type:             z.literal("data-connection"),
        sourceRid:        Source.Rid,
        syncRid:          Sync.Rid,
        syncConfig:       Sync.Config,                          // what to copy, as the sync said when this was published
        outputDatasetRid: Dataset.Rid,                          // the sync's dataset, written whole
        templateVersion:  z.number().int().positive(),          // the connector template's version it was published with
    })
    export type DataConnection = z.infer<typeof DataConnection>

    // A generation job: its merged dataset into its next generation.
    export const Holocron = z.object({
        type:          z.literal("holocron"),
        objectTypeRid: ObjectType.Rid,
        primaryKey:    Property.ApiName,
        properties:    z.record(Property.ApiName, z.object({ type: Property.Type, column: z.string() })),   // each read from its column of the input
    })
    export type Holocron = z.infer<typeof Holocron>

    export const Schema = z.discriminatedUnion("type", [CodeWorkspace, DataConnection, Holocron])
}
export type Config = z.infer<typeof Config.Schema>
