import { keepPreviousData } from '@tanstack/react-query'
import { Ontology } from '@quarry/shared/domain'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ObjectTypeFilters } from '../ObjectFilters/ObjectTypeFilters'
import { ObjectTypeIcon } from '../OntologyIcons'
import { getBackingFilters } from './backing'
import { LinkTypeSelectorContext } from './sdk/context'
import type { ChosenLinks } from './sdk/state'

import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType



// Filters on the object types that store the ticked links. Closed when none of them is stored in one.
export function LinkFilters() {

    const links = LinkTypeSelectorContext.useStore(s => s.links)

    // It stays open while the link type of another tick loads.
    const [, [linkTypes]] = LinkTypeSelectorContext.useWith(
        () => null,
        query => [{
            ...query.linkType.getMany(Object.keys(links)),
            placeholderData: keepPreviousData,
        }],
    )

    const backings = getBackings(links, linkTypes.data ?? {})
    const isOpen   = backings.length > 0

    return (
        <div data-slot='link-filters' data-open={isOpen} inert={!isOpen}
            className={cn(
                'shrink-0 overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none',
                isOpen && 'w-72',
                !isOpen && 'w-0',
            )}
        >
            {/* Taken out of the flow: the lists beside it decide the height, and it scrolls. */}
            <div className='relative h-full w-72 border-r'>
                <div className='absolute inset-0 flex flex-col'>
                    <h3 className='flex h-9 shrink-0 items-center border-b px-3 type-column-header'>Filter backing object type</h3>

                    <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-1.5'>
                        {backings.map(({ objectTypeRid, linkTypeRids }) => (
                            <BackingFilters
                                key={objectTypeRid}
                                objectTypeRid={objectTypeRid}
                                linkTypeRids={linkTypeRids}
                            />
                        ))}
                    </div>
                </div>
            </div>
        </div>
    )
}



// An object type, and the ticked links it stores.
interface Backing {
    objectTypeRid: ObjectType.Rid
    linkTypeRids:  LinkType.Rid[]
}



function BackingFilters({ objectTypeRid, linkTypeRids }: Backing) {

    const [links, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [s.links, sdk.actions])

    const [, [request]] = LinkTypeSelectorContext.useWith(
        () => null,
        query => [query.objectType.get(objectTypeRid)],
    )

    const { data: objectType } = request

    const [first] = linkTypeRids

    return (
        <section className='flex flex-col gap-1'>
            <h4 className='flex h-7 items-center gap-2 px-1.5 text-sm font-medium'>
                {!objectType && <Skeleton className='h-3 w-36' />}
                {objectType && (
                    <>
                        <ObjectTypeIcon ui={objectType.ui} size={20} />
                        <span title={objectType.name} className='min-w-0 truncate'>{objectType.name}</span>
                    </>
                )}
            </h4>

            <ObjectTypeFilters
                rid={objectTypeRid}
                filters={getBackingFilters(links[first])}
                onChange={filters => actions.setBackingFilters(linkTypeRids, objectTypeRid, filters)}
            />
        </section>
    )
}



function getBackings(links: ChosenLinks, linkTypes: Record<LinkType.Rid, LinkType>): Backing[] {

    const backings: Record<ObjectType.Rid, Backing> = {}

    for (const { linkTypeRid } of Object.values(links)) {
        const linkType = linkTypes[linkTypeRid]

        if (!linkType || linkType.backing.kind !== 'object')
            continue

        const { objectTypeRid } = linkType.backing

        backings[objectTypeRid] ??= {
            objectTypeRid,
            linkTypeRids: [],
        }

        backings[objectTypeRid].linkTypeRids.push(linkTypeRid)
    }

    return Object.values(backings)
}
