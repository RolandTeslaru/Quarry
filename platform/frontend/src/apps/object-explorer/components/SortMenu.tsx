import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'

import Quicksearch = Ontology.Query.Quicksearch

interface Props {
    request:    Quicksearch.Request
    objectType: Ontology.ObjectType | undefined
    onSort:     (sort?: Ontology.Query.Sort) => void
}



export function SortMenu({ request, objectType, onSort }: Props) {

    const { sort, text } = request

    let label = text.trim() ? 'Relevance' : 'Title'

    if (sort?.by === 'title')
        label = 'Title'
    else if (sort?.by === 'objectType')
        label = 'Object type'
    else if (sort?.by === 'property')
        label = objectType?.properties[sort.property]?.displayName ?? sort.property

    const direction = sort && 'direction' in sort ? sort.direction : 'asc'

    function sortBy(by: 'title' | 'objectType') {
        onSort({
            by,
            direction,
        })
    }

    function reverse() {
        const field = sort && sort.by !== 'relevance' ? sort : { by: 'title' as const }

        onSort({
            ...field,
            direction: direction === 'asc' ? 'desc' : 'asc',
        })
    }

    return (
        <>
            <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                    <Button size='sm' variant='minimal' endIcon='caret-down'>
                        <span className='type-secondary'>Sort by</span>
                        <span className='max-w-40 truncate'>{label}</span>
                    </Button>
                </DropdownMenu.Trigger>

                <DropdownMenu.Content align='end'>
                    {text.trim() && (
                        <DropdownMenu.Item onSelect={() => onSort()}>Relevance</DropdownMenu.Item>
                    )}

                    <DropdownMenu.Item onSelect={() => sortBy('title')}>
                        Title
                    </DropdownMenu.Item>
                    <DropdownMenu.Item onSelect={() => sortBy('objectType')}>
                        Object type
                    </DropdownMenu.Item>

                    {objectType && (
                        <>
                            <DropdownMenu.Separator />
                            <DropdownMenu.Label>Properties</DropdownMenu.Label>
                            {Object.entries(objectType.properties).map(([name, property]) => (
                                <DropdownMenu.Item
                                    key={name}
                                    onSelect={() => onSort({
                                        by:       'property',
                                        property: name,
                                        direction,
                                    })}
                                >
                                    <PropertyTypeIcon type={property.type} />
                                    {property.displayName}
                                </DropdownMenu.Item>
                            ))}
                        </>
                    )}
                </DropdownMenu.Content>
            </DropdownMenu.Root>

            {(!text.trim() || (sort && sort.by !== 'relevance')) && (
                <Button
                    variant='minimal'
                    aria-label={direction === 'asc' ? 'Sort descending' : 'Sort ascending'}
                    icon={direction === 'asc' ? 'sort-asc' : 'sort-desc'}
                    onClick={reverse}
                />
            )}
        </>
    )
}
