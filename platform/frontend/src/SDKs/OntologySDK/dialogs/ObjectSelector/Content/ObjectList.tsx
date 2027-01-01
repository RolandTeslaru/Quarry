import { Ontology } from '@quarry/shared/domain'
import { RadioGroup } from '@quarry/standard-ui/foundations/radio-group'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ListView } from '@/components/ListView'
import type { ViewOptionsState, ViewSize } from '@/hooks/useViewOptions'
import { ObjectSelectorContext } from '../sdk/context'
import { ObjectRow } from './ObjectRow'

import OObject    = Ontology.Object
import ObjectType = Ontology.ObjectType

const SKELETON_ROWS = 12

const GRID: Record<ViewSize, string> = {
    sm:      'grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-1',
    default: 'grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2',
}

interface Props {
    items:       OObject.Meta[]
    types?:      Record<ObjectType.Rid, ObjectType.Meta>
    viewOptions: ViewOptionsState
}



export function ObjectList({ items, types = {}, viewOptions }: Props) {

    const [isRadio, chosenRid] = ObjectSelectorContext.useStore(s => {
        const isRadio = !s.multiple && s.selectors.canChoose(s)

        // Ticking several is each row's own business.
        return [isRadio, isRadio && s.chosen.keys().next().value]
    })

    const { showAs, viewSize } = viewOptions

    if (!items.length)
        return <p className='p-4 text-center type-secondary'>No matching objects. Try another search or filter.</p>

    const rows = items.map(item => (
        <ObjectRow
            key={item.rid}
            item={item}
            ui={types[OObject.getTypeRid(item.rid)]?.ui}
            showAs={showAs}
            size={viewSize}
        />
    ))

    const content = showAs === 'icons' ? (
        <div className={GRID[viewSize]}>{rows}</div>
    ) : (
        <ListView.Root onCard size={viewSize} aria-label='Matching objects'>
            <ListView.Body>{rows}</ListView.Body>
        </ListView.Root>
    )

    if (!isRadio)
        return content

    return (
        <RadioGroup value={chosenRid || ''} aria-label='Select object'>
            {content}
        </RadioGroup>
    )
}



export function ObjectListSkeleton({ viewOptions }: Pick<Props, 'viewOptions'>) {

    const { showAs, viewSize } = viewOptions

    const small = viewSize === 'sm'

    if (showAs === 'list')
        return (
            <ListView.Skeleton
                onCard
                checkbox
                aria-label='Loading objects'
                count={SKELETON_ROWS}
                size={viewSize}
                rowClassName={small ? 'h-7' : 'h-9'}
                iconClassName={small ? 'size-[18px]' : 'size-6'}
            />
        )

    return (
        <div role='status' aria-label='Loading objects' className={GRID[viewSize]}>
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
                <div key={index} className='relative flex flex-col items-center gap-2 p-2'>
                    <Skeleton className='absolute top-2 left-2 size-4 rounded-sm bg-foreground/10' />
                    <Skeleton className={cn('bg-foreground/10', small ? 'size-9' : 'size-13')} />
                    <Skeleton className='my-0.5 h-3 w-3/4 bg-foreground/10' />
                </div>
            ))}
        </div>
    )
}
