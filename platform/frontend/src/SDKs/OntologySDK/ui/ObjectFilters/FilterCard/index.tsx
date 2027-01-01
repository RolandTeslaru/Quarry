import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { FloatingPointer } from '@quarry/standard-ui/foundations/floatingPointer'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { FilterDropdown } from '../FilterDropdown'
import { FilterLabel } from '../FilterLabel'
import { getPropertyName } from '../names'
import { ObjectFiltersContext } from '../sdk/context'
import { Counts } from './Counts'

import Filter     = Ontology.Query.Filter
import ObjectType = Ontology.ObjectType

interface Props {
    filter: Filter
    step:   number          // its place among all of them

    // Among the user's own. A locked one has none.
    position?: number
    editSide?: 'left' | 'right'
}



export function FilterCard({ filter, step, position = -1, editSide }: Props) {

    const [objectTypeRid, actions] = ObjectFiltersContext.useStore((s, sdk) => [s.selectors.objectTypeRid(s), sdk.actions])

    const [, [{ data: objectType }]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.objectType.get(objectTypeRid)],
    )

    const name       = getName(filter, objectType)
    const isLocked   = position < 0
    const isEditable = !isLocked && filter.type !== 'referencedBy'

    let icon: IconName = 'filter-keep'
    let title: string | undefined

    if (isLocked) {
        icon  = 'lock'
        title = 'Required filter'
    }

    return (
        <li
            className='group/step relative
                [--floating-pointer-border:color-mix(in_srgb,var(--border)_45%,transparent)]'
        >
            <FloatingPointer
                shape='sharp'
                className='absolute top-0 left-1/2 z-10 -translate-x-1/2 translate-y-[0.5px]
                    group-first/step:hidden [--floating-pointer-background:transparent]'
            />

            <div
                className='surface-panel rounded-sm border border-(--floating-pointer-border)
                    px-2 pt-4 pb-3 group-first/step:pt-2 group-first/step:[clip-path:none]
                    [clip-path:polygon(0_0,calc(50%_-_16px)_0,50%_16px,calc(50%_+_16px)_0,100%_0,100%_100%,0_100%)]'
            >
                <div className='flex items-start'>
                    {isEditable && (
                        <FilterDropdown position={position} side={editSide}>
                            <Button
                                variant='minimal'
                                aria-label={`Edit ${name} filter`}
                                className='h-auto min-w-0 flex-1 items-start justify-start gap-2
                                    p-1 text-left text-[13px] leading-5 font-normal whitespace-normal'
                            >
                                <Icon name={icon} className='mt-0.5 text-muted-foreground' />
                                <FilterLabel filter={filter} editable />
                            </Button>
                        </FilterDropdown>
                    )}

                    {!isEditable && (
                        <div
                            title={title}
                            className='flex min-w-0 flex-1 items-start gap-2 p-1 text-[13px] leading-5'
                        >
                            <Icon name={icon} className='mt-0.5 text-muted-foreground' />
                            <FilterLabel filter={filter} />
                        </div>
                    )}

                    {!isLocked && (
                        <Button
                            variant='minimal'
                            size='icon-xs'
                            icon='cross'
                            aria-label={`Remove ${name} filter`}
                            onClick={() => actions.remove(position)}
                        />
                    )}
                </div>

                <div className='mt-3 flex items-center justify-between px-1 type-secondary'>
                    Objects
                    <Counts step={step} />
                </div>
            </div>

            <FloatingPointer
                shape='sharp'
                className='absolute top-full left-1/2 z-10 -translate-x-1/2 -translate-y-[0.5px]
                    group-last/step:hidden [--floating-pointer-background:var(--surface-panel)]'
            />
        </li>
    )
}



function getName(filter: Filter, objectType: ObjectType | undefined): string {
    switch (filter.type) {
        case 'objectType':
            return 'Object type'

        case 'property':
            return getPropertyName(objectType, filter.property)

        case 'linkedTo':
            return 'Linked to'

        case 'referencedBy':
            return 'Linked objects'
    }
}
