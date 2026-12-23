import { z } from "zod"
import { LinkType } from "./LinkType"
import { Object as OntologyObject } from "./Object"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"
import { Quicksearch } from "./Quicksearch"

import Reference = OntologyObject.Reference

export namespace Wayfinder {

    export const MAX_DEPTH = 12
    export const MAX_PATHS = 100

    export const key = Reference.getKey

    export const Link = z.object({
        linkTypeRid: LinkType.Rid,
        a:           Reference.Schema,
        b:           Reference.Schema,
        via:         Reference.Schema.optional(),
        fromVia:     LinkType.SideKey.optional(),
    })
    export type Link = z.infer<typeof Link>

    export function linkKey(link: Link): string {
        return JSON.stringify([link.linkTypeRid, key(link.a), key(link.b), link.via && key(link.via), link.fromVia])
    }

    export const Relation = z.object({
        linkTypeRid: LinkType.Rid,
        side:        LinkType.SideKey,
        origin:      z.literal("intermediary").optional(),
    })
    export type Relation = z.infer<typeof Relation>

    export const Direction = Relation.extend({
        source: ObjectType.Rid,
        target: ObjectType.Rid,
        name:   z.string(),
        via:    ObjectType.Rid.optional(),
    })
    export type Direction = z.infer<typeof Direction>

    export const relationKey = (relation: Relation) =>
        `${relation.linkTypeRid}:${relation.side}:${relation.origin ?? "endpoint"}`

    export function getDirection(link: Link): Relation {
        return {
            linkTypeRid: link.linkTypeRid,
            side:        link.fromVia ?? "a",
            origin:      link.fromVia && "intermediary",
        }
    }

    // On the object a step reaches, or on the link's intermediary.
    export const Condition = Quicksearch.PropertyFilter.and(z.object({
        on: z.enum(["object", "link"]),
    }))
    export type Condition = z.infer<typeof Condition>

    export const Step = z.object({
        relations:   Relation.array(),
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

    export const Hop = Relation.extend({
        filters: Step.shape.filters,
    })
    export type Hop = z.infer<typeof Hop>

    export const Type = ObjectType.Meta.Schema.pick({
        rid:  true,
        name: true,
        ui:   true,
    })
    export type Type = z.infer<typeof Type>

    // Every relationship between the caller's live object types.
    export const Relationships = z.object({
        types:       z.record(ObjectType.Rid, Type),
        directions:  Direction.array(),
        unavailable: z.string().array(),
    })
    export type Relationships = z.infer<typeof Relationships>

    export const Traversal = z.object({
        links:   Link.array(),
        partial: z.boolean(),
    })
    export type Traversal = z.infer<typeof Traversal>

    export const Neighbors = Traversal.extend({
        types:      z.record(ObjectType.Rid, Type),
        directions: Direction.array(),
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
        hops: Hop.array().min(1).max(MAX_DEPTH),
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



    // The directions each step can follow, given where the start and the steps before it can lead.
    export function getStepDirections(directions: Direction[], { start, steps }: Pick<Search, "start" | "steps">): Direction[][] {

        const choices: Direction[][] = []

        let sources = new Set(start.types)

        for (const step of steps) {
            const chosen    = new Set(step.relations.map(relationKey))
            const available = directions.filter(direction => !sources.size || sources.has(direction.source))
            const followed  = available.filter(direction => !chosen.size || chosen.has(relationKey(direction)))
            const targets   = new Set(step.types.length ? step.types : followed.map(direction => direction.target))

            // A repeated step also sets out from the objects it reached.
            if (step.repeat > 1)
                choices.push(directions.filter(({ source }) => !sources.size || sources.has(source) || targets.has(source)))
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
    export function removeStep(directions: Direction[], { start, steps }: Pick<Search, "start" | "steps">, index: number): Step[] {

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

        const choices = getStepDirections(directions, {
            start,
            steps: remaining,
        })

        const available = new Set(choices[index].map(relationKey))
        const relations = next.relations.filter(relation => available.has(relationKey(relation)))

        // The step after the gap keeps its objects, but only a relationship that can still reach them.
        if (relations.length !== next.relations.length)
            remaining[index] = {
                ...next,
                relations,
                filters: next.filters.filter(filter => filter.on === "object"),
            }

        return remaining
    }



    export function createStep(): Step {
        return {
            relations: [],
            types:     [],
            filters:   [],
            repeat:    1,
            optional:  false,
        }
    }



    // Plan against the schema only. A shorter route gets a place before a longer alternative.
    export function planPaths(
        directions: Direction[],
        origin:     Start,
        steps:      Step[],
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

            const relations = new Set(step.relations.map(relationKey))
            const targets   = new Set(step.types)

            for (const direction of directions) {
                if (direction.source !== type || (targets.size && !targets.has(direction.target)))
                    continue

                if (relations.size && !relations.has(relationKey(direction)))
                    continue

                if (hops.length === MAX_DEPTH) {
                    partial = true
                    continue
                }

                const filters = step.filters.filter(filter => {
                    if (filter.on === 'link')
                        return filter.objectTypeRid === direction.via

                    return filter.objectTypeRid === direction.target
                })

                if (step.filters.some(filter => filter.on === 'link') && !direction.via)
                    continue

                const hop: Hop = {
                    linkTypeRid: direction.linkTypeRid,
                    side:        direction.side,
                    origin:      direction.origin,
                    filters,
                }

                const next: Branch = {
                    start,
                    type:   direction.target,
                    index:  index + 1,
                    hops:   [...hops, hop],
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
