import { use, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { FloatingPointer } from '@quarry/standard-ui/foundations/floatingPointer'
import { PanelStack, PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { number } from '@/utils/format'
import { ObjectTypePickerDropdown } from '../ObjectTypePickerDropdown'
import { PropertyTypeIcon } from '../PropertyTypeIcon'
import { PropertyFilter, valueLabel } from './PropertyFilter'
import { TypeOptions } from './TypeOptions'

import ObjectType  = Ontology.ObjectType
import Quicksearch = Ontology.Query.Quicksearch

export interface FilterProps {
    side?:      'left' | 'right'
    request:    Quicksearch.Request
    loading:    boolean
    types:      Record<ObjectType.Rid, ObjectType.Meta> | undefined
    objectType: ObjectType | undefined
    onChange:   (filters: Ontology.Query.Filter[]) => void
}

interface Props extends FilterProps {
    lockedCount?:         number
    readOnly?:            boolean
    backgroundClassName?: string
    children?:            ReactNode
}



export function Filters({ lockedCount = 0, readOnly, backgroundClassName, children, ...props }: Props) {

    const { request, types, objectType, loading, onChange } = props

    const { text, filters } = request
    const hasTypes          = types && Object.keys(types).length > 0

    const [, [counts]] = OntologySDK.useWith(
        () => null,
        query => [query.object.getFilterCounts({
            text,
            filters,
        })],
    )

    if (props.side === 'left' && !filters.length)
        return <TypeOptions {...props} searchable />

    function remove(index: number) {
        if (index === 0)
            return onChange([])

        onChange(filters.filter((_, position) => position !== index))
    }

    return (
        <>
            <ScrollArea.Root className={cn('min-h-0 flex-1', backgroundClassName)}>
                <div className='p-2'>
                    {!filters.length && (
                        <section className='surface-panel rounded-sm border p-2 dark:border-transparent'>
                            <h4 className='type-column-header px-2 py-1'>Object types</h4>
                            {!loading && !hasTypes && (
                                <p className='type-secondary p-2'>No readable object types are indexed.</p>
                            )}
                            <TypeOptions {...props} />
                        </section>
                    )}

                    <ol className='flex flex-col gap-2 [--floating-pointer-width:56px] [--floating-pointer-height:20px]'>
                        {filters.map((filter, index) => (
                            <FilterStep
                                key={index}
                                {...props}
                                position={index}
                                locked={index < lockedCount}
                                filter={filter}
                                counts={counts.data?.steps[index]}
                                counting={counts.isLoading}
                                onRemove={() => remove(index)}
                            />
                        ))}
                    </ol>

                    {counts.isError && (
                        <div className='mt-2'>
                            <ErrorNotice error={counts.error} />
                            <Button size='sm' icon='refresh' onClick={() => void counts.refetch()}>
                                Retry counts
                            </Button>
                        </div>
                    )}
                </div>
            </ScrollArea.Root>

            {children}

            {!readOnly && (!lockedCount || objectType) && (
                <div className='flex shrink-0 items-center gap-2 border-t p-2'>
                    {props.side === 'left' && filters.length > lockedCount && (
                        <Button
                            variant='minimal'
                            icon='trash'
                            aria-label='Clear all filters'
                            onClick={() => onChange(filters.slice(0, lockedCount))}
                        />
                    )}
                    <FilterEditor {...props} position={filters.length}>
                        <Button
                            intent='primary'
                            className='min-w-0 flex-1'
                            endIcon='caret-up'
                            disabled={!hasTypes || loading || filters.length >= 32}
                        >
                            {objectType ? 'Add filter' : 'Filter by type'}
                        </Button>
                    </FilterEditor>
                </div>
            )}
        </>
    )
}

interface StepProps extends FilterProps {
    position: number
    locked:   boolean
    filter:   Ontology.Query.Filter
    counts?:  Quicksearch.FilterCounts.Response['steps'][number]
    counting: boolean
    onRemove: () => void
}



function FilterStep({ position, locked, filter, counts, counting, onRemove, ...props }: StepProps) {

    const { types, objectType } = props

    let name = 'Object type'
    let text = 'Keeping objects of type '
    let value: ReactNode

    switch (filter.type) {
        case 'objectType':
            value = filter.rids.map(rid => types?.[rid]?.name ?? '…').join(' or ')
            break
        case 'property':
            name  = objectType?.properties[filter.property]?.displayName ?? filter.property
            text  = `Keeping objects where ${name} `
            value = describeCondition(filter)
            break
        case 'referencedBy':
            name  = 'Linked objects'
            text  = 'Keeping objects linked from '
            value = <ReferencedBy filter={filter} />
    }

    const label = (
        <>
            <Icon name={locked ? 'lock' : 'filter-keep'} className='mt-0.5 text-muted-foreground' />
            <span className='wrap-anywhere'>
                {text}
                <span className={cn('font-medium', !locked && 'underline decoration-dotted underline-offset-4')}>
                    {value}
                </span>
            </span>
        </>
    )

    return (
        <li
            className='group/step relative [--floating-pointer-border:color-mix(in_srgb,var(--border)_45%,transparent)]'
        >
            <FloatingPointer
                shape='sharp'
                className='absolute top-0 left-1/2 z-10 -translate-x-1/2 translate-y-[0.5px] group-first/step:hidden
                    [--floating-pointer-background:transparent]'
            />

            <div
                className='surface-panel rounded-sm border border-(--floating-pointer-border)
                    px-2 pt-4 pb-3 group-first/step:pt-2 group-first/step:[clip-path:none]
                    [clip-path:polygon(0_0,calc(50%_-_16px)_0,50%_16px,calc(50%_+_16px)_0,100%_0,100%_100%,0_100%)]'
            >
                {locked ? (
                    <div className='flex items-start gap-2 p-1 text-[13px] leading-5' title='Required filter'>
                        {label}
                    </div>
                ) : (
                    <div className='flex items-start'>
                        <FilterEditor {...props} position={position}>
                            <Button
                                variant='minimal'
                                aria-label={`Edit ${name} filter`}
                                className='h-auto min-w-0 flex-1 items-start justify-start gap-2
                                    p-1 text-left text-[13px] leading-5 font-normal whitespace-normal'
                            >
                                {label}
                            </Button>
                        </FilterEditor>
                        <Button
                            variant='minimal'
                            size='icon-xs'
                            icon='cross'
                            aria-label={`Remove ${name} filter`}
                            onClick={onRemove}
                        />
                    </div>
                )}

                <div className='mt-3 flex items-center justify-between px-1 type-secondary'>
                    Objects
                    {counting && <Skeleton className='h-3 w-20 bg-foreground/10' />}
                    {counts && (
                        <span className='flex items-center gap-1 tabular-nums'>
                            {number(counts.before)}
                            <Icon name='chevron-right' className='size-3' />
                            {number(counts.after)}
                        </span>
                    )}
                </div>
            </div>

            <FloatingPointer
                shape='sharp'
                className='absolute top-full left-1/2 z-10 -translate-x-1/2 -translate-y-[0.5px] group-last/step:hidden
                    [--floating-pointer-background:var(--surface-panel)]'
            />
        </li>
    )
}

interface ReferencedByProps {
    filter: Extract<Ontology.Query.Filter, { type: 'referencedBy' }>
}



function ReferencedBy({ filter }: ReferencedByProps) {

    const [, [source]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(filter.objectTypeRid)],
    )

    return (
        <>
            {source.data?.name ?? '…'}
            <span className='font-normal'> where</span>
            {filter.filters.map((condition, index) => (
                <span key={index} className='block'>
                    {source.data?.properties[condition.property]?.displayName ?? condition.property}
                    {' '}
                    {describeCondition(condition)}
                </span>
            ))}
        </>
    )
}

interface EditorProps extends Pick<FilterProps, 'side' | 'request' | 'types' | 'objectType' | 'onChange'> {
    position:   number
    children:   ReactElement
    placement?: 'left' | 'right'

    // Properties holding an object's key, which are picked as objects instead of values.
    references?:        Record<Ontology.Property.ApiName, ObjectType.Rid>
    onSelectReference?: (property: Ontology.Property.ApiName) => void
}



export function FilterEditor(props: EditorProps) {

    const { request, types, objectType, position, placement, references, onChange, onSelectReference, children } = props

    const current         = request.filters[position]
    const [open, setOpen] = useState(false)

    let side: 'top' | 'left' | 'right' = placement ?? 'top'

    if (current && !placement)
        side = props.side === 'left' ? 'right' : 'left'

    function filterTypes(rids: ObjectType.Rid[]) {
        if (!rids.length)
            return onChange([])

        onChange([{
            type: 'objectType',
            rids,
        }])
    }

    if (position === 0 || !objectType) {
        const first = request.filters[0]

        return (
            <ObjectTypePickerDropdown
                multiple
                side={side}
                value={first?.type === 'objectType' ? first.rids : []}
                include={rid => types?.[rid] !== undefined}
                onChange={filterTypes}
                changeNotice={request.filters.length > 1
                    ? 'Changing the object types will clear the property filters.'
                    : undefined}
            >
                {children}
            </ObjectTypePickerDropdown>
        )
    }

    const editing = current?.type === 'property' && objectType.properties[current.property] !== undefined

    function handleApply(filter: Ontology.Query.Filter) {
        const next = [...request.filters]
        next[position] = filter

        setOpen(false)
        onChange(next)
    }

    function handleSelectReference(property: Ontology.Property.ApiName) {
        setOpen(false)
        onSelectReference?.(property)
    }

    const filterProps = {
        request,
        objectType,
        position,
        onApply:  handleApply,
        onCancel: () => setOpen(false),
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>{children}</Popover.Trigger>
            <Popover.Content
                side={side}
                sideOffset={side === 'top' ? 1 : 10}
                collisionPadding={12}
                className='w-80 px-0'
            >
                <PanelStack className='max-h-[min(28rem,80vh)]'>
                    {editing && <PropertyFilter {...filterProps} property={current.property} />}

                    {!editing && (
                        <PropertyOptions
                            filterProps={filterProps}
                            references={references}
                            onSelectReference={handleSelectReference}
                        />
                    )}
                </PanelStack>
            </Popover.Content>
        </Popover.Root>
    )
}

interface PropertyOptionsProps {
    filterProps:       Omit<ComponentProps<typeof PropertyFilter>, 'property' | 'onBack'>
    references?:       EditorProps['references']
    onSelectReference: (property: Ontology.Property.ApiName) => void
}



function PropertyOptions({ filterProps, references = {}, onSelectReference }: PropertyOptionsProps) {

    const stack = use(PanelStackContext)

    const { objectType } = filterProps

    function handleSelect(property: Ontology.Property.ApiName) {
        if (references[property])
            onSelectReference(property)
        else
            stack.push(<PropertyFilter {...filterProps} property={property} onBack={stack.pop} />)
    }

    return (
        <>
            <h3 className='shrink-0 truncate px-3 py-1 type-column-header'>
                {objectType.name} properties
            </h3>
            <div className='overflow-y-auto overscroll-contain mask-y-from-[calc(100%-0.5rem)] scroll-py-2 px-1 py-2'>
                {Object.entries(objectType.properties).map(([name, definition]) => (
                    <Button
                        key={name}
                        variant='minimal'
                        className='h-8 w-full justify-start gap-2 px-2 font-normal hover:bg-accent'
                        onClick={() => handleSelect(name)}
                    >
                        <PropertyTypeIcon type={definition.type} />
                        <span className='flex-1 truncate text-left'>{definition.displayName}</span>
                        <Icon name='chevron-right' className='text-muted-foreground' />
                    </Button>
                ))}
            </div>
        </>
    )
}



export function describeCondition(filter: Ontology.Query.Filter.Property): string {
    switch (filter.operator) {
        case 'missing':
            return 'is missing'
        case 'present':
            return 'is present'
        case 'in':
            return 'is ' + filter.values.map(valueLabel).join(' or ')
        case 'contains':
            return `contains “${filter.value}”`
        case 'range': {
            const bounds = []

            if (filter.from !== undefined)
                bounds.push(`≥ ${filter.from}`)

            if (filter.to !== undefined)
                bounds.push(`< ${filter.to}`)

            return bounds.join(' and ')
        }
    }
}
