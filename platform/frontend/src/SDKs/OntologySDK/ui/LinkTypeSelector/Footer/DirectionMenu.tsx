import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { number } from '@/utils/format'
import { DIRECTION_ICONS } from '../direction-icons'
import { LinkTypeSelectorContext } from '../sdk/context'

import LinkType = Ontology.LinkType

const LABELS: Record<LinkType.Direction, string> = {
    forward: 'Forward',
    reverse: 'Reverse',
    both:    'Both',
}



// Which links to show: the ones going out of the object types they start from, into them, or all of them.
export function DirectionMenu() {

    const [direction, { fromObjectTypeRids }, canPickTargets, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [
        s.direction,
        s.options,
        s.selectors.canPickTargets(s),
        sdk.actions,
    ])

    const [, [types]] = LinkTypeSelectorContext.useWith(
        () => null,
        query => [query.objectType.meta.getMany(fromObjectTypeRids)],
    )

    const [only, ...others] = Object.values(types.data ?? {})

    let source = `${number(fromObjectTypeRids.length)} object types`

    if (only && !others.length)
        source = only.name

    const hints: Record<LinkType.Direction, string> = {
        forward: `Out of ${source}`,
        reverse: `Into ${source}`,
        both:    'Either way',
    }

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button size='sm' variant='minimal' icon={DIRECTION_ICONS[direction]} endIcon='caret-down'
                    aria-label={`Link direction: ${LABELS[direction]}`}
                    title={`Link direction: ${LABELS[direction]}`}
                >
                    {/* Without the Target column, there's only room for the arrow. */}
                    {canPickTargets && LABELS[direction]}
                </Button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Content align='start'>
                <DropdownMenu.RadioGroup value={direction}>
                    {LinkType.Direction.options.map(option => (
                        <DropdownMenu.RadioItem key={option} value={option}
                            onSelect={() => actions.setDirection(option)}
                        >
                            <Icon name={DIRECTION_ICONS[option]} size={14} />
                            {LABELS[option]}
                            <span className='ml-auto pl-4 type-secondary'>{hints[option]}</span>
                        </DropdownMenu.RadioItem>
                    ))}
                </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}
