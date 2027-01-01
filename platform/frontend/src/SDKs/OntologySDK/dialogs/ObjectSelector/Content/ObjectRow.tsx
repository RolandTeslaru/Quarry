import { memo } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { RadioGroupItem } from '@quarry/standard-ui/foundations/radio-group'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ListView } from '@/components/ListView'
import type { ShowAs, ViewSize } from '@/hooks/useViewOptions'
import { ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ObjectPreview } from '@/SDKs/OntologySDK/ui/objects/ObjectPreview'
import { ObjectSelectorContext } from '../sdk/context'

import OObject = Ontology.Object

interface Props {
    item:   OObject.Meta
    ui?:    Ontology.ObjectType.Ui      // its type's, not the whole type: a reload gives types new dates each time
    showAs: ShowAs
    size:   ViewSize
}



// One object, as a row or an icon. It reads only its own tick, so ticking one leaves the others as they are.
export const ObjectRow = memo(function ObjectRow({ item, ui, showAs, size }: Props) {

    const [isInspected, actions] = ObjectSelectorContext.useStore((s, sdk) => [
        s.inspected !== null && s.inspected.rid === item.rid,
        sdk.actions,
    ])

    const { inspect } = actions.details

    const title = getTitle(item)
    const small = size === 'sm'

    if (showAs === 'icons')
        return (
            <div
                aria-current={isInspected}
                className='relative min-w-0 rounded-md hover:bg-accent aria-[current=true]:bg-highlight'
            >
                <div className='absolute top-2 left-2 z-10 flex'><Tick item={item} /></div>
                <Button
                    variant='minimal'
                    shouldBounce={false}
                    className='h-auto w-full flex-col gap-2 p-2 hover:bg-transparent'
                    title={title}
                    onClick={() => inspect(item)}
                >
                    {ui && <ObjectInstanceIcon ui={ui} size={small ? 36 : 52} />}
                    <span className='w-full truncate text-xs'>{title}</span>
                </Button>
            </div>
        )

    return (
        <ListView.Row
            aria-current={isInspected}
            className='hover:[&>td]:bg-accent! aria-[current=true]:[&>td]:bg-highlight!'
        >
            <ListView.Cell className='p-0'>
                <div className='flex items-center pl-2'>
                    <Tick item={item} />
                    <Button
                        variant='minimal'
                        shouldBounce={false}
                        className={cn(
                            'min-w-0 flex-1 justify-start gap-2 px-2 text-left hover:bg-transparent',
                            small ? 'h-7 text-xs' : 'h-9',
                        )}
                        title={title}
                        onClick={() => inspect(item)}
                    >
                        <ObjectPreview item={item} ui={ui} size={small ? 18 : 24} />
                    </Button>
                </div>
            </ListView.Cell>
        </ListView.Row>
    )
})



function Tick({ item }: Pick<Props, 'item'>) {

    const [canChoose, multiple, isChosen, actions] = ObjectSelectorContext.useStore((s, sdk) => [
        s.selectors.canChoose(s),
        s.multiple,
        s.chosen.has(item.rid),
        sdk.actions,
    ])

    const { choose } = actions.selection

    const label = `Select ${getTitle(item)}`

    if (!canChoose)
        return null

    if (!multiple)
        return <RadioGroupItem value={item.rid} aria-label={label} onClick={() => choose([item], true)} />

    return (
        <Checkbox
            aria-label={label}
            checked={isChosen}
            onCheckedChange={checked => choose([item], checked === true)}
        />
    )
}



function getTitle(item: OObject.Meta): string {
    return item.title || OObject.getPrimaryKey(item.rid)
}
