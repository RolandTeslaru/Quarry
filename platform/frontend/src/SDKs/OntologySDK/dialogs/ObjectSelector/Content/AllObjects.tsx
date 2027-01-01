import { Pagination } from '@/components/Pagination'
import type { ViewOptionsState } from '@/hooks/useViewOptions'
import { ObjectSelectorContext } from '../sdk/context'
import { ObjectList, ObjectListSkeleton } from './ObjectList'

interface Props {
    viewOptions: ViewOptionsState
}



export function AllObjects({ viewOptions }: Props) {

    const [request, canSearch, query] = ObjectSelectorContext.useStore((s, sdk) => [
        s.selectors.searchRequest(s),
        s.selectors.canSearch(s),
        sdk.query,
    ])

    const objects = Pagination.useScroll(offset => query.object.quickSearch({
        ...request,
        page: {
            ...request.page,
            offset,
        },
    }), { enabled: canSearch })

    const skeleton = <ObjectListSkeleton viewOptions={viewOptions} />

    if (!canSearch)
        return skeleton

    return (
        <Pagination.QueryResult request={objects} skeleton={skeleton}>
            {({ items, pages }) => (
                <ObjectList
                    items={items}
                    // The first page's come last, and win: the rows already there keep theirs when more load.
                    types={Object.assign({}, ...pages.map(page => page.types).reverse())}
                    viewOptions={viewOptions}
                />
            )}
        </Pagination.QueryResult>
    )
}
