import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { FolderFlatIllustration } from '@quarry/standard-ui/icons'
import type { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '../../../sdk'
import { App } from '@/AppKit'
import { AuthSDK } from '@/SDKs/AuthSDK/sdk'
import { CatalogSDK } from '@/SDKs/CatalogSDK/sdk'
import { LineageExplorerSDK } from '@/SDKs/LineageExplorerSDK/sdk'
import { resourceGlyph } from '@/routes/shell.layout/components/apps'
import { useLibraryExplorer } from '../root'

/**
 * "+ New" for the open folder: a folder, a dataset (from a file) or a lineage exploration — or, at the
 * top, a project (workspace admins only). Each opens its SDK's dialog. Sources
 * are connected from the Data Connection app.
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
                <DropdownMenu.Item onSelect={() => CatalogSDK.dialogs.dataset.openCreateFromFile({ parentRid: cwd })}>
                    <TypeGlyph type='dataset' />
                    Dataset
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => LineageExplorerSDK.dialogs.exploration.openCreate({ parentRid: cwd })}>
                    <TypeGlyph type='lineage-exploration' />
                    Lineage exploration
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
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
