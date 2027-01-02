import { Fragment, use, type ReactNode } from 'react'
import { Icon } from '@quarry/standard-ui/icons'
import { Library } from '@quarry/shared/domain'
import { MenuContext, PanelItem } from '@/components/StackedMenu'
import { LibrarySDK } from '../../sdk'
import { Copy } from './Copy'
import { OpenIn } from './OpenIn'
import { RenamePanel } from './RenamePanel'
import type { MenuResource } from './resource'
import { TrashPanel } from './TrashPanel'

type Item = 'openIn' | 'rename' | 'move' | 'copy' | 'trash'

interface ResourceProps {
    resource: MenuResource
}

interface TrashProps extends ResourceProps {
    // What trashing it does, when it's more than leaving the Library.
    trashDescription?: string
}

interface ItemsProps extends TrashProps {
    // The ones that make no sense where this is: moving, on a page that doesn't show folders.
    exclude?: readonly Item[]
}



/**
 * What any resource offers, in a StackedDropdownMenu or a StackedContextMenu. An app puts its own items before these:
 *
 *   <ResourceMenu.Items resource={workspace} exclude={['move']} />
 */
function Items({ resource, exclude = [], trashDescription }: ItemsProps) {

    const Menu = use(MenuContext)

    const items: Record<Item, ReactNode> = {
        openIn: <OpenIn resource={resource} />,
        rename: <Rename resource={resource} />,
        move:   <Move resource={resource} />,
        copy:   <Copy resource={resource} />,
        trash:  <Trash resource={resource} trashDescription={trashDescription} />,
    }

    const hidden = new Set(exclude)

    if (UNTRASHABLE_TYPES.includes(resource.type))
        hidden.add('trash')

    const groups = GROUPS
        .map(group => group.filter(item => !hidden.has(item)))
        .filter(group => group.length)

    return groups.map((group, index) => (
        <Fragment key={group[0]}>
            {index > 0 && <Menu.Separator />}
            {group.map(item => <Fragment key={item}>{items[item]}</Fragment>)}
        </Fragment>
    ))
}

const GROUPS: Item[][] = [
    ['openIn'],
    ['rename', 'move', 'copy'],
    ['trash'],
]

// The ontology's own definitions: objects, links and actions depend on them.
const UNTRASHABLE_TYPES: Library.Resource.Type[] = ['object-type', 'link-type', 'action-type']



function Rename({ resource }: ResourceProps) {
    return <PanelItem icon='edit' panel={<RenamePanel resource={resource} />}>Rename…</PanelItem>
}



function Move({ resource }: ResourceProps) {

    const Menu = use(MenuContext)

    // A project is at the top of the tree: there's nowhere to move it.
    if (!resource.parentRid)
        return null

    function handleSelect() {
        LibrarySDK.dialogs.resource.openSelector({
            accept:     Library.Resource.CONTAINERS,
            initialCwd: resource.parentRid ?? undefined,
            onSelect:   parent => {
                if (parent.rid === resource.parentRid)
                    return

                // The action reports its own failure.
                void LibrarySDK.actions.resource.move(resource, parent.rid).catch(() => {})
            },
        })
    }

    return (
        <Menu.Item onSelect={handleSelect}>
            <Icon name='arrow-right' />
            Move to…
        </Menu.Item>
    )
}



function Trash({ resource, trashDescription }: TrashProps) {
    return (
        <PanelItem icon='trash' variant='destructive'
            panel={<TrashPanel resource={resource} description={trashDescription} />}
        >
            Move to trash…
        </PanelItem>
    )
}



export const ResourceMenu = {
    Items,
    OpenIn,
    Rename,
    Move,
    Copy,
    Trash,
}
