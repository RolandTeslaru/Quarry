import { z } from "zod"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { Resource } from "../Library/Resource"
import { ResourceScope } from "../Gatekeeper/ResourceScope"
import { User } from "../Identity/User"
import { ObjectType } from "../Ontology/ObjectType"
import { Config as RuntimeConfig } from "./Runtime/Config"

/**
 * How to compute some resources — datasets, and object types' indexes: the runtime that runs it,
 * its input datasets and its outputs. Published by producers (a workspace's checks, per commit);
 * builds only read them. Immutable — a new version is a new recipe.
 */
export namespace Recipe {

    /** A RID, but not a library resource. */
    export type  Rid = Foundations.Rid<"forge", "recipe">
    export const Rid = Foundations.Rid.generateSchema("forge", "recipe")
    export const createRid = () => Foundations.Rid.create("forge", "recipe")

    /** How a job writes its outputs: replacing each dataset's view, or adding to it — by a column, for an incremental sync. */
    export const OutputTransaction = z.discriminatedUnion("type", [
        z.object({ type: z.literal("snapshot") }),
        z.object({ type: z.literal("append"), incrementalColumn: z.string().min(1).nullable() }),
    ])
    export type OutputTransaction = z.infer<typeof OutputTransaction>

    /** One resource the recipe writes, by its kind: a dataset's transaction its runtime opens and commits, an object type's index version Forge does. */
    export const Output = z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("dataset"), transaction: OutputTransaction }),
        z.object({ kind: z.literal("object-type") }),                      // its index, in Holocron (Ontology)
    ])
    export type Output = z.infer<typeof Output>

    /** What the recipe needs, and the action its publisher and its builds' creators must hold on it. */
    export const Input = z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("dataset"),    gatekeeperAction: z.literal("read") }),               // a dataset it reads
        z.object({ kind: z.literal("credential"), gatekeeperAction: z.enum(["read", "write"]) }),       // what its runtime connects with: read for a sync's, write when its own code sees the values
        z.object({ kind: z.literal("source"),     gatekeeperAction: z.literal("write") }),              // a Data Connection source its code connects to: Data Connection reveals its credential to the job
    ])
    export type Input = z.infer<typeof Input>

    export const Compute = z.object({
        cpuCores: z.number().positive(),
        memoryGb: z.number().positive(),
    })
    export type Compute = z.infer<typeof Compute>

    export const Schema = z.object({
        rid:               Rid,
        producerRid:       Resource.Rid,
        branch:            Foundations.Branch,
        runtimeConfig:     RuntimeConfig.Schema,
        inputs:            z.record(Resource.Rid, Input),                   // each resource it needs, and the action it needs on it
        outputs:           z.record(Resource.Rid, Output)                   // each resource it writes, and how a job writes it
            .refine((outputs) => Object.keys(outputs).length > 0, "A recipe writes at least one resource"),
        compute:           Compute,
        publishedBy:       User.Rid.nullable(),          // null = the system
        publishedAt:       z.coerce.date(),
    })

    /**
     * What the recipe computes the output from: two recipes with equal ones compute it the same way.
     * Compute resources aside — more memory isn't new logic. Inputs are a set, so sorted.
     */
    export const getComputation = (recipe: Pick<Recipe, "runtimeConfig" | "inputs" | "outputs">, outputRid: Resource.Rid) => ({
        runtimeConfig:    recipe.runtimeConfig,
        inputDatasetRids: getDatasetInputs(recipe).sort(),
        output:           recipe.outputs[outputRid],
    })

    /** The resources the recipe writes, whatever their kind. */
    export const getOutputs = (recipe: Pick<Recipe, "outputs">) => Object.keys(recipe.outputs) as Resource.Rid[]

    /** The resources the recipe needs, whatever their kind. */
    export const getInputs = (recipe: Pick<Recipe, "inputs">) => Object.keys(recipe.inputs) as Resource.Rid[]

    /** The datasets the recipe reads: what its plan, its staleness, its lineage and its computation go by. */
    export function getDatasetInputs(recipe: Pick<Recipe, "inputs">): Dataset.Rid[] {
        const datasets: Dataset.Rid[] = []

        for (const rid of getInputs(recipe))
            if (recipe.inputs[rid].kind === "dataset")
                datasets.push(rid as Dataset.Rid)

        return datasets
    }

    /**
     * What a job of the recipe may touch, as its token's scope: read on its producer (its code, or its source), each
     * input at its action, write on its outputs — the higher where one appears twice. Nothing else, whatever its user
     * may do.
     */
    export function getJobScope(recipe: Pick<Recipe, "producerRid" | "inputs" | "outputs">): ResourceScope {
        const scope: ResourceScope = {}

        ResourceScope.allow(scope, recipe.producerRid, "read")

        for (const rid of getInputs(recipe))
            ResourceScope.allow(scope, rid, recipe.inputs[rid].gatekeeperAction)

        for (const rid of getOutputs(recipe))
            ResourceScope.allow(scope, rid, "write")

        return scope
    }

    /** The datasets the recipe writes, and how a job writes each. */
    export function getDatasetOutputs(recipe: Pick<Recipe, "outputs">): Record<Dataset.Rid, OutputTransaction> {
        const datasets: Record<Dataset.Rid, OutputTransaction> = {}

        for (const rid of getOutputs(recipe)) {
            const output = recipe.outputs[rid]

            if (output.kind === "dataset")
                datasets[rid as Dataset.Rid] = output.transaction
        }

        return datasets
    }

    /** The object types whose indexes the recipe writes. */
    export function getObjectTypeOutputs(recipe: Pick<Recipe, "outputs">): ObjectType.Rid[] {
        const objectTypes: ObjectType.Rid[] = []

        for (const rid of getOutputs(recipe))
            if (recipe.outputs[rid].kind === "object-type")
                objectTypes.push(rid as ObjectType.Rid)

        return objectTypes
    }

    /** The resources some recipes write, the datasets they read, and every input with the action it needs. */
    export interface Resources {
        producerOf:   Record<Resource.Rid, Recipe>         // which of them writes each output
        outputs:      Set<Resource.Rid>
        inputs:       Set<Dataset.Rid>
        inputActions: ResourceScope                        // the highest any of them needs, where two share an input
    }

    export function getResources(recipes: Record<Rid, Recipe>): Resources {
        const resources: Resources = { producerOf: {}, outputs: new Set(), inputs: new Set(), inputActions: {} }

        for (const recipe of Object.values(recipes)) {
            for (const outputRid of getOutputs(recipe)) {
                resources.producerOf[outputRid] = recipe
                resources.outputs.add(outputRid)
            }

            for (const datasetRid of getDatasetInputs(recipe))
                resources.inputs.add(datasetRid)

            for (const rid of getInputs(recipe))
                ResourceScope.allow(resources.inputActions, rid, recipe.inputs[rid].gatekeeperAction)
        }

        return resources
    }
}
export type Recipe = z.infer<typeof Recipe.Schema>
