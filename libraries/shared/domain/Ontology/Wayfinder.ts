import { z } from "zod"
import { Link } from "./Link"
import { LinkType } from "./LinkType"
import { Object as OntologyObject } from "./Object"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"
import { Quicksearch } from "./Quicksearch"

export namespace Wayfinder {

    export const MAX_DEPTH = 12
    export const MAX_PATHS = 100

    // One way to traverse a link type. It names no objects: following it finds the links.
    export namespace Hop {

        export const Schema = z.object({
            linkTypeRid: LinkType.Rid,
            side:        LinkType.SideKey,                          // the side it leaves from
            origin:      z.literal("intermediary").optional(),      // it leaves from the relationship object instead
        })

        // With its name, and the object types it runs between.
        export namespace Details {

            export const Schema = Hop.Schema.extend({
                source:       ObjectType.Rid,
                target:       ObjectType.Rid,
                name:         z.string(),
                intermediary: ObjectType.Rid.optional(),
            })
        }
        export type Details = z.infer<typeof Details.Schema>



        export const getKey = (hop: Hop) =>
            `${hop.linkTypeRid}:${hop.side}:${hop.origin ?? "endpoint"}`



        /** The hop that takes a link the way it points. */
        export function getForLink({ linkTypeRid, intermediary }: Link): Hop {
            return {
                linkTypeRid,
                side:   intermediary?.side ?? "from",
                origin: intermediary?.side && "intermediary",
            }
        }
    }
    export type Hop = z.infer<typeof Hop.Schema>



    // On the object a step reaches, or on the link's intermediary.
    export const Condition = Quicksearch.PropertyFilter.and(z.object({
        on: z.enum(["object", "link"]),
    }))
    export type Condition = z.infer<typeof Condition>

    export const Step = z.object({
        hops:        Hop.Schema.array(),
        types:       ObjectType.Rid.array(),
        filters:     Condition.array(),
        repeat:      z.number().int().min(1).max(MAX_DEPTH),
        repeatFrom:  z.number().int().nonnegative().optional(),
        optional:    z.boolean(),
        skipThrough: z.number().int().nonnegative().optional(),
    })
    export type Step = z.infer<typeof Step>

    // The objects a search sets out from.
    export const Start = Step.pick({
        types:   true,
        filters: true,
    })
    export type Start = z.infer<typeof Start>

    export const Search = z.object({
        name:  z.string().trim().min(1).max(100),
        start: Start.default({
            types:   [],
            filters: [],
        }),
        steps: Step.array().min(1).max(MAX_DEPTH),
    })
    export type Search = z.infer<typeof Search>

    export const Type = ObjectType.Meta.Schema.pick({
        rid:  true,
        name: true,
        ui:   true,
    })
    export type Type = z.infer<typeof Type>

    // Every relationship between the caller's live object types.
    export const Relationships = z.object({
        types:       z.record(ObjectType.Rid, Type),
        hops:        Hop.Details.Schema.array(),
        unavailable: z.string().array(),
    })
    export type Relationships = z.infer<typeof Relationships>

    export const Traversal = z.object({
        links:   Link.Schema.array(),
        partial: z.boolean(),
    })
    export type Traversal = z.infer<typeof Traversal>

    export const Neighbors = Traversal.extend({
        types: z.record(ObjectType.Rid, Type),
        hops:  Hop.Details.Schema.array(),
    })
    export type Neighbors = z.infer<typeof Neighbors>

    export const Graph = Neighbors.extend({
        items:       OntologyObject.Meta.Schema.array(),
        unavailable: z.string().array(),
    })
    export type Graph = z.infer<typeof Graph>



    export const Path = z.object({
        start: z.object({
            objectTypeRid: ObjectType.Rid,
            filters:       Quicksearch.PropertyFilter.array(),
        }),
        hops: Hop.Schema.extend({ filters: Step.shape.filters }).array().min(1).max(MAX_DEPTH),
    })
    export type Path = z.infer<typeof Path>

    interface Branch extends Path {
        type:   ObjectType.Rid
        index:  number
        visits: number[]
    }

    const MAX_BRANCHES = 5_000



    export function createKeyFilter(
        { rid, properties }: Pick<ObjectType, "rid" | "properties">,
        property:            Property.ApiName,
        keys:                OntologyObject.PK[],
    ): Extract<Quicksearch.PropertyFilter, { operator: "in" }> {

        const numeric = properties[property].type === "integer"

        return {
            type:          "property",
            objectTypeRid: rid,
            property,
            operator:      "in",
            values:        keys.map(key => numeric ? Number(key) : key),
        }
    }



    export function createSearch(start: Start = { types: [], filters: [] }): Search {
        return {
            name:  "New search",
            start,
            steps: [createStep()],
        }
    }



    // The hops each step can take, given where the start and the steps before it can lead.
    export function getStepHops(hops: Hop.Details[], { start, steps }: Pick<Search, "start" | "steps">): Hop.Details[][] {

        const choices: Hop.Details[][] = []

        let sources = new Set(start.types)

        for (const step of steps) {
            const chosen    = new Set(step.hops.map(Hop.getKey))
            const available = hops.filter(hop => !sources.size || sources.has(hop.source))
            const followed  = available.filter(hop => !chosen.size || chosen.has(Hop.getKey(hop)))
            const targets   = new Set(step.types.length ? step.types : followed.map(hop => hop.target))

            // A repeated step also sets out from the objects it reached.
            if (step.repeat > 1)
                choices.push(hops.filter(({ source }) => !sources.size || sources.has(source) || targets.has(source)))
            else
                choices.push(available)

            if (step.optional)
                for (const source of sources)
                    targets.add(source)

            sources = targets
        }

        return choices
    }



    // The steps left once one is removed, still pointing at the same neighbours.
    export function removeStep(hops: Hop.Details[], { start, steps }: Pick<Search, "start" | "steps">, index: number): Step[] {

        const remaining = steps.filter((_, position) => position !== index).map(step => {
            const { skipThrough, repeatFrom } = step

            return {
                ...step,
                skipThrough: skipThrough !== undefined && skipThrough >= index ? skipThrough - 1 : skipThrough,
                repeatFrom:  repeatFrom !== undefined && repeatFrom > index ? repeatFrom - 1 : repeatFrom,
            }
        })

        const next = remaining[index]

        if (!next)
            return remaining

        const choices = getStepHops(hops, {
            start,
            steps: remaining,
        })

        const available = new Set(choices[index].map(Hop.getKey))
        const kept      = next.hops.filter(hop => available.has(Hop.getKey(hop)))

        // The step after the gap keeps its objects, but only a relationship that can still reach them.
        if (kept.length !== next.hops.length)
            remaining[index] = {
                ...next,
                hops:    kept,
                filters: next.filters.filter(filter => filter.on === "object"),
            }

        return remaining
    }



    // The steps with one more, just before the last: that's the end.
    export function insertStep(steps: Step[], step: Step): Step[] {

        const end = steps.length - 1

        const shifted = steps.map(step => {
            const { skipThrough, repeatFrom } = step

            return {
                ...step,
                skipThrough: skipThrough === end ? end + 1 : skipThrough,
                repeatFrom:  repeatFrom === end ? end + 1 : repeatFrom,
            }
        })

        return [
            ...shifted.slice(0, end),
            step,
            clearLinks(shifted[end]),
        ]
    }



    // Its links were chosen for the objects before it: with others there, it follows any.
    export function clearLinks(step: Step): Step {
        return {
            ...step,
            hops:    [],
            filters: step.filters.filter(filter => filter.on === "object"),
        }
    }



    export function createStep(): Step {
        return {
            hops:     [],
            types:    [],
            filters:  [],
            repeat:   1,
            optional: false,
        }
    }



    // Plan against the schema only. A shorter route gets a place before a longer alternative.
    export function planPaths(
        available: Hop.Details[],
        origin:    Start,
        steps:     Step[],
    ) {

        const queue: Branch[] = []
        const paths = new Map<string, Path>()

        for (const type of origin.types)
            queue.push({
                type,
                start: {
                    objectTypeRid: type,
                    filters:       origin.filters.filter(filter => filter.objectTypeRid === type),
                },
                index:  0,
                visits: [],
                hops:   [],
            })

        let partial = false

        for (const branch of queue) {
            const { type, start, index, visits, hops } = branch

            if (queue.length > MAX_BRANCHES || paths.size >= MAX_PATHS) {
                partial = true
                break
            }

            const step = steps[index]

            if (!step) {
                if (hops.length)
                    paths.set(JSON.stringify([start, hops]), {
                        start,
                        hops,
                    })
                continue
            }

            if (step.optional)
                queue.push({
                    ...branch,
                    index: Math.max(index, step.skipThrough ?? index) + 1,
                })

            const chosen  = new Set(step.hops.map(Hop.getKey))
            const targets = new Set(step.types)

            for (const hop of available) {
                if (hop.source !== type || (targets.size && !targets.has(hop.target)))
                    continue

                if (chosen.size && !chosen.has(Hop.getKey(hop)))
                    continue

                if (hops.length === MAX_DEPTH) {
                    partial = true
                    continue
                }

                const filters = step.filters.filter(filter => {
                    if (filter.on === 'link')
                        return filter.objectTypeRid === hop.intermediary

                    return filter.objectTypeRid === hop.target
                })

                // Among any link types, a filter on links leaves out those with nothing to filter. A chosen one stays.
                if (!chosen.size && !hop.intermediary && step.filters.some(filter => filter.on === 'link'))
                    continue

                const taken: Path["hops"][number] = {
                    linkTypeRid: hop.linkTypeRid,
                    side:        hop.side,
                    origin:      hop.origin,
                    filters,
                }

                const next: Branch = {
                    start,
                    type:   hop.target,
                    index:  index + 1,
                    hops:   [...hops, taken],
                    visits,
                }
                queue.push(next)

                const count = (visits[index] ?? 0) + 1

                if (count < step.repeat) {
                    const from = step.repeatFrom ?? index
                    const loop = [...visits]

                    loop.fill(0, from, index)
                    loop[index] = count
                    queue.push({
                        ...next,
                        index:  from,
                        visits: loop,
                    })
                }
            }
        }

        return {
            paths: [...paths.values()].sort((a, b) => a.hops.length - b.hops.length),
            partial,
        }
    }
}
