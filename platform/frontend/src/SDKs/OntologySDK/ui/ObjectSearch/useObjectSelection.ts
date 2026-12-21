import { useEffect, useRef, useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { matchesSearch } from '@/hooks/useSearch'
import { useTask } from '@/hooks/useTask'

import Instance    = Ontology.Object.Instance
import Reference   = Ontology.Object.Reference
import Quicksearch = Ontology.Quicksearch

const PAGE_SIZE = 100



export function useObjectSelection(request: Quicksearch.Request, initial: readonly Instance[], multiple: boolean) {

    const [chosen, setChosen] = useState(() => {
        const objects = new Map<string, Instance>()

        for (const item of initial)
            objects.set(Reference.getKey(item.object), item)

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

    function choose(items: Iterable<Instance>, checked: boolean) {
        const next = multiple ? new Map(chosen) : new Map<string, Instance>()

        for (const item of items) {
            const key = Reference.getKey(item.object)

            if (checked)
                next.set(key, item)
            else
                next.delete(key)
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
            const result = await OntologySDK.actions.query.quickSearch({
                ...request,
                page: {
                    limit: PAGE_SIZE,
                    offset,
                },
            })

            if (canceled.current)
                return

            for (const item of result.items)
                next.set(Reference.getKey(item.object), item)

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



export function getSelectionPage(chosen: ReadonlyMap<string, Instance>, request: Quicksearch.Request) {

    const { filters, text, page } = request

    const first   = filters[0]
    const types   = new Set(first?.type === 'objectType' ? first.rids : [])
    const matches: Instance[] = []

    for (const item of chosen.values()) {
        const { object, title } = item

        if (types.size && !types.has(object.objectTypeRid))
            continue

        if (text && !matchesSearch(title, text) && !matchesSearch(object.primaryKey, text))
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
