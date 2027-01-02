import { Fragment, use, type ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Icon } from '@quarry/standard-ui/icons'
import { Library } from '@quarry/shared/domain'
import { MenuContext, PanelItem, StackedDropdownMenu } from '@/components/StackedMenu'
import { LibrarySDK } from '../../sdk'
import { Copy } from './Copy'
import { OpenIn } from './OpenIn'
import { RenamePanel } from './RenamePanel'
import type { MenuResource } from './resource'
import { TrashPanel } from './TrashPanel'

type Item = 'open' | 'openIn' | 'rename' | 'move' | 'copy' | 'trash'

interface ResourceProps {
    resource: MenuResource
}

interface TrashProps extends ResourceProps {
    // What trashing it does, when it's more than leaving the Library.
    trashDescription?: string
}

interface OpenProps {
    onOpen: () => void
}

interface RowMenuProps extends ResourceProps, OpenProps {}

interface ItemsProps extends TrashProps, Partial<OpenProps> {
    // The ones that make no sense where this is: moving, on a page that doesn't show folders.
    exclude?: readonly Item[]
}



/** The "…" of a row in an app's list, when the app has no items of its own to add. */
function RowMenu({ resource, onOpen }: RowMenuProps) {
    return (
        <StackedDropdownMenu
            align='end'
            trigger={<Button variant='minimal' size='sm' icon='more' aria-label={`${resource.name} actions`} />}
        >
            <Items resource={resource} exclude={['move']} onOpen={onOpen} />
        </StackedDropdownMenu>
    )
}



/**
 * What any resource offers, in a StackedDropdownMenu or a StackedContextMenu. An app puts its own items before these:
 *
 *   <ResourceMenu.Items resource={workspace} exclude={['move']} onOpen={…} />
 */
function Items({ resource, exclude = [], onOpen, trashDescription }: ItemsProps) {

    const Menu = use(MenuContext)

    const items: Record<Item, ReactNode> = {
        open:   onOpen && <Open onOpen={onOpen} />,
        openIn: <OpenIn resource={resource} />,
        rename: <Rename resource={resource} />,
        move:   <Move resource={resource} />,
        copy:   <Copy resource={resource} />,
        trash:  <Trash resource={resource} trashDescription={trashDescription} />,
    }

    const hidden = new Set(exclude)

    if (!onOpen)
        hidden.add('open')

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
    ['open', 'openIn'],
    ['rename', 'move', 'copy'],
    ['trash'],
]

// The ontology's own definitions: objects, links and actions depend on them.
const UNTRASHABLE_TYPES: Library.Resource.Type[] = ['object-type', 'link-type', 'action-type']



// In this tab, as clicking it does.
function Open({ onOpen }: OpenProps) {

    const Menu = use(MenuContext)

    return (
        <Menu.Item onSelect={onOpen}>
            <Icon name='document-open' />
            Open here
        </Menu.Item>
    )
}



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
    RowMenu,
    Items,
    Open,
    OpenIn,
    Rename,
    Move,
    Copy,
    Trash,
}
