import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { FolderFlatIllustration } from '@quarry/standard-ui/icons'
import { Foundations, type Library } from '@quarry/shared/domain'
import type { Creator } from '@/AppKit/definition'
import { LibrarySDK } from '../../../sdk'
import { App } from '@/AppKit'
import { constellationApp } from '@/apps/constellation/definition'
import { objectExplorerApp } from '@/apps/object-explorer/definition'
import { AuthSDK } from '@/SDKs/AuthSDK/sdk'
import { APPS, resourceGlyph } from '@/routes/shell.layout/components/apps'
import { useLibraryExplorer } from '../root'

type Creatable = [Library.Resource.Type, Creator]

interface CreatableGroup {
    label: string
    items: Creatable[]
}

// What every app creates, in the apps' order: each one's dialog, and its SDK, load once it's chosen. An app
// that creates one type shares a block with the others like it; one that creates several gets a group of its
// own, under its heading.
const SINGLES: Creatable[] = []
const GROUPS: CreatableGroup[] = []

for (const app of APPS) {
    const items = Foundations.getEntries(app.creates ?? {})

    if (items.length === 1)
        SINGLES.push(...items)

    if (items.length > 1)
        GROUPS.push({ label: app.createsLabel ?? app.label, items })
}

// Temporary, to see them in New before their resource types exist: choosing one does nothing yet.
const PREVIEWS = [
    { app: objectExplorerApp, label: 'Object exploration' },
    { app: constellationApp,  label: 'Constellation' },
]

/**
 * "+ New" for the open folder: a folder, then what the apps create (their definitions' `creates`) — or, at
 * the top, a project (workspace admins only).
 */
export function CreateBtn() {
    const { cwd } = useLibraryExplorer()
    const isAdmin = AuthSDK.useStore(state => state.user?.workspaceRole === 'admin')

    if (cwd === null) {
        return (
            <Button
                intent='success'
                icon='plus'
                disabled={!isAdmin}
                onClick={() => LibrarySDK.dialogs.project.openCreate()}
            >
                New project
            </Button>
        )
    }

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button intent='success' icon='plus' endIcon='caret-down'>New</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end'>
                <DropdownMenu.Item onSelect={() => LibrarySDK.dialogs.folder.openCreate({ parentRid: cwd })}>
                    <FolderFlatIllustration className='size-4' />
                    Folder
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                {SINGLES.map(item => <CreatableItem key={item[0]} item={item} parentRid={cwd} />)}

                {GROUPS.map(group => (
                    <DropdownMenu.Group key={group.label}>
                        <DropdownMenu.Separator />
                        <DropdownMenu.Label>{group.label}</DropdownMenu.Label>
                        {group.items.map(item => <CreatableItem key={item[0]} item={item} parentRid={cwd} />)}
                    </DropdownMenu.Group>
                ))}

                <DropdownMenu.Group>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Label>Search</DropdownMenu.Label>
                    {PREVIEWS.map(({ app, label }) => (
                        <DropdownMenu.Item key={app.id}>
                            <App.Glyph glyph={app.glyph} size={16} bare />
                            {label}
                        </DropdownMenu.Item>
                    ))}
                </DropdownMenu.Group>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}

interface CreatableItemProps {
    item:      Creatable
    parentRid: Library.Resource.Rid
}

/** One type an app creates: its mark and name; chosen, its app's dialog opens for a new one in the folder. */
function CreatableItem({ item, parentRid }: CreatableItemProps) {
    const [type, creator] = item

    return (
        <DropdownMenu.Item onSelect={() => void creator.open(parentRid)}>
            <TypeGlyph type={type} />
            {creator.label}
        </DropdownMenu.Item>
    )
}

interface TypeGlyphProps {
    type: Library.Resource.Type
}

/** A resource type's mark as in the item view — its app's glyph, bare — at menu size. */
function TypeGlyph({ type }: TypeGlyphProps) {
    const glyph = resourceGlyph(type)

    if (!glyph)
        return null

    return <App.Glyph glyph={glyph} size={16} bare />
}
