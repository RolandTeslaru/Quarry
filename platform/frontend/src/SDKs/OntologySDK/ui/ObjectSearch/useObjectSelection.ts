import { useEffect, useRef, useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { matchesSearch } from '@/hooks/useSearch'
import { useTask } from '@/hooks/useTask'

import OObject     = Ontology.Object
import Quicksearch = Ontology.Query.Quicksearch

const PAGE_SIZE = 100



export function useObjectSelection(request: Quicksearch.Request, initial: readonly OObject.Meta[], multiple: boolean) {

    const [chosen, setChosen] = useState(() => {
        const objects = new Map<OObject.Rid, OObject.Meta>()

        for (const item of initial)
            objects.set(item.rid, item)

        return objects
    })

    const [loaded, setLoaded] = useState(0)
    const [task, withTask]    = useTask()
    const canceled            = useRef(false)

    function cancel() {
        canceled.current = true
    }

    useEffect(() => {
        task.reset()

        return cancel
    }, [request])

    function choose(items: Iterable<OObject.Meta>, checked: boolean) {
        const next = multiple ? new Map(chosen) : new Map<OObject.Rid, OObject.Meta>()

        for (const item of items) {
            if (checked)
                next.set(item.rid, item)
            else
                next.delete(item.rid)
        }

        setChosen(next)
    }

    const selectAll = withTask(async (page: Quicksearch.Response) => {
        if (request.page.offset === 0 && page.nextOffset === null) {
            choose(page.items, true)
            return
        }

        canceled.current = false
        setLoaded(0)

        // Publish the full selection only after every page succeeds.
        const next = new Map(chosen)
        let offset: number | null = 0

        while (offset !== null) {
            const result = await OntologySDK.actions.object.quickSearch({
                ...request,
                page: {
                    limit: PAGE_SIZE,
                    offset,
                },
            })

            if (canceled.current)
                return

            for (const item of result.items)
                next.set(item.rid, item)

            setLoaded(offset + result.items.length)
            offset = result.nextOffset
        }

        setChosen(next)
    })

    return {
        chosen,
        choose,
        selectAll,
        cancel,
        loaded,
        pending: task.pending,
        error:   task.error,
        clear:   () => setChosen(new Map()),
    }
}



export function getSelectionPage(chosen: ReadonlyMap<OObject.Rid, OObject.Meta>, request: Quicksearch.Request) {

    const { filters, text, page } = request

    const first   = filters[0]
    const types   = new Set(first?.type === 'objectType' ? first.rids : [])
    const matches: OObject.Meta[] = []

    for (const item of chosen.values()) {
        const { rid, title } = item

        if (types.size && !types.has(OObject.getTypeRid(rid)))
            continue

        if (text && !matchesSearch(title, text) && !matchesSearch(OObject.getPrimaryKey(rid), text))
            continue

        matches.push(item)

        if (matches.length > page.offset + page.limit)
            break
    }

    // Deselecting the last item on a page returns to the preceding page.
    const last   = Math.max(0, Math.ceil(matches.length / page.limit) - 1)
    const offset = Math.min(page.offset, last * page.limit)
    const end    = offset + page.limit

    return {
        items:      matches.slice(offset, end),
        offset,
        nextOffset: end < matches.length ? end : null,
    }
}
