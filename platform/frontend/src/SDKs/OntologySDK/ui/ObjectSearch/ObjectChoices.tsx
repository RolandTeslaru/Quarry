import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { RadioGroup, RadioGroupItem } from '@quarry/standard-ui/foundations/radio-group'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ListView } from '@/components/ListView'
import type { ShowAs, ViewSize } from '@/hooks/useViewOptions'
import { ObjectInstanceIcon } from '../OntologyIcons'
import { ObjectPreview } from './ObjectPreview'

import Instance = Ontology.Object.Instance

const GRID: Record<ViewSize, string> = {
    sm:      'grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-1',
    default: 'grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2',
}

interface Props {
    multiple:  boolean
    readOnly?: boolean
    items:     Instance[]
    types:     Record<Ontology.ObjectType.Rid, Ontology.ObjectType.Meta> | undefined
    chosen:    ReadonlyMap<string, Instance>
    active:    string | null
    showAs:    ShowAs
    size:      ViewSize
    onInspect: (item: Instance) => void
    disabled:  boolean
    onChange:  (items: Iterable<Instance>, checked: boolean) => void
}



export function ObjectChoices(props: Props) {

    const { multiple, readOnly, items, types, chosen, active, showAs, size, onInspect, disabled, onChange } = props

    if (!items.length)
        return <p className='p-4 text-center type-secondary'>No matching objects. Try another search or filter.</p>

    const small = size === 'sm'

    const choices = items.map(item => {
        const { object } = item
        const title      = item.title || object.primaryKey
        const key        = Ontology.Object.Reference.getKey(object)
        const type       = types?.[object.objectTypeRid]

        const control = !readOnly && (multiple ? (
            <Checkbox
                aria-label={`Select ${title}`}
                disabled={disabled}
                checked={chosen.has(key)}
                onCheckedChange={checked => onChange([item], checked === true)}
            />
        ) : (
            <RadioGroupItem
                value={key}
                aria-label={`Select ${title}`}
                onClick={() => onChange([item], true)}
            />
        ))

        if (showAs === 'icons')
            return (
                <div
                    key={key}
                    aria-current={active === key}
                    className='relative min-w-0 rounded-md hover:bg-accent aria-[current=true]:bg-highlight'
                >
                    <div className='absolute top-2 left-2 z-10 flex'>{control}</div>
                    <Button
                        variant='minimal'
                        shouldBounce={false}
                        className='h-auto w-full flex-col gap-2 p-2 hover:bg-transparent'
                        title={title}
                        onClick={() => onInspect(item)}
                    >
                        {type && <ObjectInstanceIcon ui={type.ui} size={small ? 36 : 52} />}
                        <span className='w-full truncate text-xs'>{title}</span>
                    </Button>
                </div>
            )

        return (
            <ListView.Row
                key={key}
                aria-current={active === key}
                className='hover:[&>td]:bg-accent! aria-[current=true]:[&>td]:bg-highlight!'
            >
                <ListView.Cell className='p-0'>
                    <div className='flex items-center pl-2'>
                        {control}
                        <Button
                            variant='minimal'
                            shouldBounce={false}
                            className={cn(
                                'min-w-0 flex-1 justify-start gap-2 px-2 text-left hover:bg-transparent',
                                small ? 'h-7 text-xs' : 'h-9',
                            )}
                            title={title}
                            onClick={() => onInspect(item)}
                        >
                            <ObjectPreview item={item} type={type} size={small ? 18 : 24} />
                        </Button>
                    </div>
                </ListView.Cell>
            </ListView.Row>
        )
    })

    const content = showAs === 'icons' ? (
        <div className={GRID[size]}>{choices}</div>
    ) : (
        <ListView.Root onCard size={size} aria-label='Matching objects'>
            <ListView.Body>{choices}</ListView.Body>
        </ListView.Root>
    )

    if (multiple || readOnly)
        return content

    return (
        <RadioGroup value={chosen.keys().next().value ?? ''} aria-label='Select object'>
            {content}
        </RadioGroup>
    )
}

interface SkeletonProps extends Pick<Props, 'showAs' | 'size'> {
    count: number
}



export function ObjectChoicesSkeleton({ count, showAs, size }: SkeletonProps) {

    const small = size === 'sm'

    if (showAs === 'list')
        return (
            <ListView.Skeleton
                onCard
                checkbox
                aria-label='Loading objects'
                count={count}
                size={size}
                rowClassName={small ? 'h-7' : 'h-9'}
                iconClassName={small ? 'size-[18px]' : 'size-6'}
            />
        )

    return (
        <div role='status' aria-label='Loading objects' className={GRID[size]}>
            {Array.from({ length: count }, (_, index) => (
                <div key={index} className='relative flex flex-col items-center gap-2 p-2'>
                    <Skeleton className='absolute top-2 left-2 size-4 rounded-sm bg-foreground/10' />
                    <Skeleton className={cn('bg-foreground/10', small ? 'size-9' : 'size-13')} />
                    <Skeleton className='my-0.5 h-3 w-3/4 bg-foreground/10' />
                </div>
            ))}
        </div>
    )
}
