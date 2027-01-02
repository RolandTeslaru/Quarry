import { use } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Icon } from '@quarry/standard-ui/icons'
import { useSearch } from '@/hooks/useSearch'
import { PropertyTypeIcon } from '../../PropertyTypeIcon'
import { LinkedToPanel } from './LinkedToPanel'
import { PropertyPanel } from './PropertyPanel'

// From edge to edge. Its focus ring is drawn inside, where the list doesn't cut it off.
const ROW = `h-8 w-full justify-start gap-2 rounded-none px-3 font-normal transition-none
    hover:bg-accent focus-visible:ring-inset`

export interface KeyProperties {
    has:      (property: Ontology.Property.ApiName) => boolean
    onSelect: (property: Ontology.Property.ApiName) => void
}

interface Props {
    position:       number
    objectType:     Ontology.ObjectType
    allowLinkedTo?: boolean
    keyProperties?: KeyProperties
    onClose:        () => void
}



// The first step of a new filter: what to filter by.
export function PropertyList({ position, objectType, allowLinkedTo, keyProperties, onClose }: Props) {

    const stack = use(PanelStackContext)

    const { rid, name, properties } = objectType

    const searchLabel = `Search properties for ${name}`

    const search = useSearch(
        Object.entries(properties),
        ([apiName, property]) => `${property.displayName} ${apiName}`,
    )

    function handleSelectProperty(property: Ontology.Property.ApiName) {

        if (keyProperties && keyProperties.has(property)) {
            onClose()
            return keyProperties.onSelect(property)
        }

        stack.push(
            <PropertyPanel
                position={position}
                objectType={objectType}
                property={property}
                onBack={stack.pop}
                onClose={onClose}
            />,
        )
    }

    function handleSelectLinkedTo() {
        stack.push(
            <LinkedToPanel
                position={position}
                objectTypeRid={rid}
                onBack={stack.pop}
                onClose={onClose}
            />,
        )
    }

    return (
        <div className='flex min-h-0 w-80 max-w-full flex-col'>
            <SearchInput
                size='sm'
                variant='ghost-no-focus'
                className='text-xs'
                wrapperClassName='shrink-0 border-b p-1'
                placeholder={searchLabel}
                aria-label={searchLabel}
                onSearch={search.setQuery}
                delay={0}
            />

            {/* The padding is as tall as the fade, so the last row scrolls clear of it. */}
            <div
                key={search.query}
                className='min-h-0 scroll-pb-4 overflow-y-auto overscroll-contain pb-4
                    mask-b-from-[calc(100%-1rem)]'
            >
                {!search.results.length && (
                    <p className='px-3 py-2 type-secondary'>No matching properties.</p>
                )}

                {search.results.map(([apiName, property]) => (
                    <Button
                        key={apiName}
                        variant='minimal'
                        className={ROW}
                        onClick={() => handleSelectProperty(apiName)}
                    >
                        <PropertyTypeIcon type={property.type} />
                        <span className='flex-1 truncate text-left'>{property.displayName}</span>
                        <Icon name='chevron-right' className='text-muted-foreground' />
                    </Button>
                ))}
            </div>

            {allowLinkedTo && (
                <div className='shrink-0 border-t'>
                    <Button
                        variant='minimal'
                        className={ROW}
                        onClick={handleSelectLinkedTo}
                    >
                        <Icon name='link' classic className='w-5 text-muted-foreground' />
                        <span className='flex-1 text-left'>Linked to</span>
                        <Icon name='chevron-right' className='text-muted-foreground' />
                    </Button>
                </div>
            )}
        </div>
    )
}
