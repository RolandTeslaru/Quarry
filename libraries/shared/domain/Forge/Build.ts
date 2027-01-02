import { z } from "zod"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { Resource } from "../Library/Resource"
import { User } from "../Identity/User"
import { Recipe } from "./Recipe"
import * as HelpersMod from "./helpers"

/** One request to bring resources — datasets, so far — up to date on a branch: the jobs it resolved to, run in dependency order. */
export namespace Build {

    /** A RID, but not a library resource. */
    export type  Rid = Foundations.Rid<"forge", "build">
    export const Rid = Foundations.Rid.generateSchema("forge", "build")
    export const createRid = () => Foundations.Rid.create("forge", "build")

    /** Which resources to build — recipes' outputs, whatever their kind — in Foundry's three scopes. Inputs are datasets. A resource no recipe builds is a conflict. */
    export const Target = z.discriminatedUnion("type", [
        // Exactly these — their own jobs, inputs as they are. What a Build button does.
        z.object({ type: z.literal("manual"),     resourceRids: Resource.Rid.array().min(1) }),
        // These and every out-of-date ancestor.
        z.object({ type: z.literal("upstream"),   resourceRids: Resource.Rid.array().min(1) }),
        // Only what lies between the inputs and the targets.
        z.object({ type: z.literal("connecting"), inputRids:    Dataset.Rid.array().min(1), resourceRids: Resource.Rid.array().min(1) }),
    ])
    export type Target = z.infer<typeof Target>

    export import getConnectingRecipes = HelpersMod.getConnectingRecipes

    /**
     * What a build runs, as an adjacency list: every recipe it resolved to
     * (one job each) mapped to its children — the recipes that read its outputs
     * and wait for it — and the roots, which wait for nothing. Fixed when the
     * build is created.
     */
    export namespace Plan {

        export const Schema = z.object({
            roots:    Recipe.Rid.array(),                         // none: nothing was out of date
            children: z.record(Recipe.Rid, Recipe.Rid.array()),   // every node; a leaf has none
        })

        /** The nodes the node waits for. */
        export function getParents(plan: Plan, node: Recipe.Rid): Recipe.Rid[] {
            const parents: Recipe.Rid[] = []

            for (const parent of Object.keys(plan.children))
                if (plan.children[parent].includes(node))
                    parents.push(parent)

            return parents
        }

        export import CycleError = HelpersMod.PlanCycleError
        export import create = HelpersMod.createPlan

        /** Every node downstream of the node: its children, theirs, and so on. */
        export function getDescendants(plan: Plan, node: Recipe.Rid): Set<Recipe.Rid> {
            const descendants = new Set<Recipe.Rid>()
            const next = [...plan.children[node]]

            while (next.length > 0) {
                const child = next.pop()!

                if (descendants.has(child))
                    continue

                descendants.add(child)
                next.push(...plan.children[child])
            }

            return descendants
        }

        /** Every node in the order it can run: the roots, then each node once all its parents are before it. */
        export function getOrder(plan: Plan): Recipe.Rid[] {
            const order: Recipe.Rid[] = []
            const placed = new Set<Recipe.Rid>()
            const next = [...plan.roots]

            while (next.length > 0) {
                const node = next.shift()!

                if (placed.has(node))
                    continue

                order.push(node)
                placed.add(node)

                for (const child of plan.children[node])
                    if (getParents(plan, child).every(parent => placed.has(parent)))
                        next.push(child)
            }

            return order
        }

        /** The finished node's children whose parents have all succeeded — they may run now. */
        export function getReadyChildren(plan: Plan, finished: Recipe.Rid, succeeded: Set<Recipe.Rid>): Recipe.Rid[] {
            const ready: Recipe.Rid[] = []

            for (const child of plan.children[finished]) {
                let allSucceeded = true

                for (const parent of getParents(plan, child))
                    if (!succeeded.has(parent))
                        allSucceeded = false

                if (allSucceeded)
                    ready.push(child)
            }

            return ready
        }
    }
    export type Plan = z.infer<typeof Plan.Schema>

    /** What a build does when one of its jobs fails: how often the job is tried again, then what its failure cancels. */
    export namespace FailureStrategy {

        /**
         * What a job's failure cancels: only its descendants — the jobs that need its outputs, directly or
         * further down; independent branches run on, and the build fails once they've finished — or the whole build, at once.
         */
        export const OnJobFailure = z.enum(["cancel-descendants", "cancel-build"])
        export type  OnJobFailure = z.infer<typeof OnJobFailure>

        export const Schema = z.object({
            onJobFailure:  OnJobFailure.default("cancel-descendants"),
            jobRetryCount: z.number().int().nonnegative().default(0),    // attempts after the first, for each job
        })
    }

    // Lists sort by it in this order: what needs attention first.
    export const Status = z.enum(["failed", "running", "canceled", "succeeded"])
    export type  Status = z.infer<typeof Status>

    // Schedule.Rid, generated here: Schedule imports Build.
    const ScheduleRid = Foundations.Rid.generateSchema("forge", "schedule")

    export const Schema = z.object({
        rid:              Rid,
        branch:           Foundations.Branch,
        fallbackBranches: Foundations.Branch.array(),   // where to find recipes and inputs the branch hasn't got, in order
        target:           Target,
        plan:             Plan.Schema,
        forceBuild:       z.boolean(),                  // build fresh outputs too
        failureStrategy:  FailureStrategy.Schema,
        status:           Status,
        createdBy:        User.Rid.nullable(),          // null = the system
        scheduleRid:      ScheduleRid.nullable(),       // the schedule that started it; null: started by hand
        createdAt:        z.coerce.date(),
        finishedAt:       z.coerce.date().nullable(),
    })
}
export type Build = z.infer<typeof Build.Schema>
