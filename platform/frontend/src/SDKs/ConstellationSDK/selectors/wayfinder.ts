import { Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from '../sdk'

import Link = Ontology.Link

type Run = ConstellationSDK.Wayfinder.Run

export const wayfinderSelectors = {

    // Every path that's ticked has run.
    isFinished({ included, results }: Run): boolean {
        return included.size > 0 && Object.keys(results).length === included.size
    },



    hasMatches({ results }: Run): boolean {
        return Object.values(results).some(result => result.links.length)
    },



    // What was found that isn't on the canvas yet. Several paths can find the same link.
    getNewLinks({ results }: Run, canvasLinks: Link[]): Link[] {

        const existing = new Set(canvasLinks.map(Link.getId))
        const links    = new Map<Link.Id, Link>()

        for (const result of Object.values(results))
            for (const link of result.links) {
                const id = Link.getId(link)

                if (!existing.has(id))
                    links.set(id, link)
            }

        return [...links.values()]
    },
}
