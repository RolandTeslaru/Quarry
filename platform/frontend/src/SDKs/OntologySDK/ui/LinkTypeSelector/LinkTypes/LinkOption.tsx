import { memo } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Tooltip } from '@quarry/standard-ui/foundations/tooltip'
import { Icon } from '@quarry/standard-ui/icons'
import { getLinkName } from '../../ObjectFilters/names'
import { ObjectTypeIcon } from '../../OntologyIcons'
import { Option } from '../Column'
import { DIRECTION_ICONS } from '../direction-icons'
import { LinkTypeSelectorContext } from '../sdk/context'

import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType

interface Props {
    link:        LinkType
    objectTypes: Record<ObjectType.Rid, ObjectType.Meta>
}



// Read from the type it starts from: Company, Operated aircraft, Aircraft. The arrows are the way the link goes.
// It reads only its own tick, so ticking one leaves the others as they are.
export const LinkOption = memo(function LinkOption({ link, objectTypes }: Props) {

    const [isTicked, direction, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [
        s.links[link.rid] !== undefined,
        s.selectors.getDirection(s, link),
        sdk.actions,
    ])

    const { from, to } = link.sides

    let start = from
    let end   = to

    if (direction === 'reverse') {
        start = to
        end   = from
    }

    let name = getLinkName(link, direction)

    // Both ways, the arrows say so. Both names would be a lot to read: the other one is in the tooltip.
    if (direction === 'both')
        name = from.displayName

    return (
        <Option value={link.rid} checked={isTicked} onToggle={() => actions.toggleLink(link)}>
            <NamedIcon type={objectTypes[start.objectTypeRid]} />
            <DirectionArrow direction={direction} />

            {/* Its place is kept when there's no cube, so the names line up. */}
            <span className='flex w-3.5 shrink-0'>
                {link.backing.kind === 'object' && <BackingHint />}
            </span>
            <span title={getLinkName(link, direction)} className='-ml-0.5 min-w-0 flex-1 truncate'>{name}</span>

            <DirectionArrow direction={direction} />
            <NamedIcon type={objectTypes[end.objectTypeRid]} />
        </Option>
    )
})



// An object type's icon, which says its name on hover: the row has no room for it.
function NamedIcon({ type }: { type: ObjectType.Meta }) {
    return (
        <Tooltip.Root>
            <Tooltip.Trigger asChild>
                <span className='flex shrink-0'>
                    <ObjectTypeIcon ui={type.ui} size={20} />
                    <span className='sr-only'>{type.name}</span>
                </span>
            </Tooltip.Trigger>
            <Tooltip.Content side='top'>{type.name}</Tooltip.Content>
        </Tooltip.Root>
    )
}



// Takes the row's colour while it's highlighted.
function DirectionArrow({ direction }: { direction: LinkType.Direction }) {
    return (
        <Icon name={DIRECTION_ICONS[direction]} size={12}
            className='shrink-0 text-muted-foreground in-data-[selected=true]:text-current'
        />
    )
}



// Marks a link that an object stores: ticking it opens that object type's filters.
function BackingHint() {
    return (
        <Tooltip.Root>
            <Tooltip.Trigger asChild>
                <span className='flex shrink-0 text-muted-foreground in-data-[selected=true]:text-current'>
                    <Icon name='cube' size={14} classic />
                    <span className='sr-only'>Backed by an object type:</span>
                </span>
            </Tooltip.Trigger>
            <Tooltip.Content side='top'>Backed by an object type you can filter</Tooltip.Content>
        </Tooltip.Root>
    )
}
