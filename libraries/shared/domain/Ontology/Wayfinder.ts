import { z } from "zod"
import { LinkType } from "./LinkType"
import { Object as OntologyObject } from "./Object"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"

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

    export const Condition = z.object({
        objectTypeRid: ObjectType.Rid,
        property:      Property.ApiName,
        on:            z.enum(["object", "link"]),
        operator:      z.enum(["equals", "excludes", "contains", "atLeast", "below", "present", "missing"]),
        value:         z.string().max(512),
    })
    export type Condition = z.infer<typeof Condition>

    export const Step = z.object({
        relations:    Relation.array(),
        types:        ObjectType.Rid.array(),
        filters:      Condition.array(),
        intersection: Reference.Schema.array(),
        repeat:       z.number().int().min(1).max(MAX_DEPTH),
        repeatFrom:   z.number().int().nonnegative().optional(),
        optional:     z.boolean(),
        skipThrough:  z.number().int().nonnegative().optional(),
    })
    export type Step = z.infer<typeof Step>

    export const Search = z.object({
        name:  z.string().trim().min(1).max(100),
        steps: Step.array().min(1).max(MAX_DEPTH),
    })
    export type Search = z.infer<typeof Search>

    export const Hop = Relation.extend({
        filters:      Step.shape.filters,
        intersection: Step.shape.intersection,
    })
    export type Hop = z.infer<typeof Hop>

    export const Type = ObjectType.Meta.Schema.pick({
        rid:  true,
        name: true,
        ui:   true,
    })
    export type Type = z.infer<typeof Type>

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



    export interface Path {
        start: ObjectType.Rid
        hops:  Hop[]
    }

    interface Branch extends Path {
        type:   ObjectType.Rid
        index:  number
        visits: number[]
    }

    const MAX_BRANCHES = 5_000



    export function createStep(direction?: Direction): Step {
        return {
            relations:    direction ? [direction] : [],
            types:        direction ? [direction.target] : [],
            filters:      [],
            intersection: [],
            repeat:       1,
            optional:     false,
        }
    }



    // Plan against the schema only. A shorter route gets a place before a longer alternative.
    export function planPaths(
        starts:     Iterable<Reference>,
        directions: Direction[],
        steps:      Step[],
    ) {

        const types = new Set<ObjectType.Rid>()

        for (const object of starts)
            types.add(object.objectTypeRid)

        const queue: Branch[] = []
        const paths = new Map<string, Path>()

        for (const type of types)
            queue.push({
                type,
                start:  type,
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
                    linkTypeRid:  direction.linkTypeRid,
                    side:         direction.side,
                    origin:       direction.origin,
                    filters,
                    intersection: step.intersection,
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
