import { useState } from 'react'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '../sdk'
import { LibraryExplorer, type Cwd } from '../ui/LibraryExplorer'

const LIBRARY_SELECTOR_DIALOG_ID = 'library-selector'

export namespace LibrarySelector {

    /** What may be chosen: resource types, or anything. */
    export type Accept = Library.Resource.Type | 'any'

    export interface Options {
        /** One type, or several; everything else in the explorer is disabled. Projects and folders still open. */
        accept:      Accept | readonly Accept[]
        /** The folder it opens in; by default, the projects. */
        initialCwd?: Library.Resource.Rid
        /** Stays open under what `onSelect` opens next, to come back to; the caller closes it. */
        keepOpen?:   boolean
        onSelect:    (resource: Library.Resource.Base) => void
        /** It closed, however: after a choice (after `onSelect`), or by Cancel, Escape or the overlay. */
        onClose?:    () => void
    }
}

const NOUNS: Record<Library.Resource.Type, string> = {
    'project':             'a project',
    'folder':              'a folder',
    'dataset':             'a dataset',
    'mediaset':            'a mediaset',
    'source':              'a source',
    'credential':          'a credential',
    'workspace':           'a code workspace',
    'lineage-exploration': 'a lineage exploration',
    'object-exploration':  'an object exploration',
    'constellation':       'a constellation',
    'dossier':             'a dossier',
    'object-type':         'an object type',
    'link-type':           'a link type',
    'action-type':         'an action type',
    'schedule':            'a schedule',
}

const titleOf = (accept: readonly LibrarySelector.Accept[]) =>
    accept.length === 1 && accept[0] !== 'any' ? `Select ${NOUNS[accept[0]]}` : 'Select an item'

/**
 * Choose a resource from the Library — the explorer's tree and folder view in
 * a dialog (after PretzelGraph's LibrarySelector). Projects and folders open
 * as you click them; an accepted container is chosen with "Select '<name>'",
 * anything else by clicking it.
 *
 *   LibrarySDK.dialogs.resource.openSelector({ accept: 'folder', onSelect: folder => … })
 */
export function openLibrarySelectorDialog(options: LibrarySelector.Options) {
    const accept = Array.isArray(options.accept) ? options.accept : [options.accept as LibrarySelector.Accept]

    DialogSDK.actions.push(LIBRARY_SELECTOR_DIALOG_ID, dialog => (
        <LibrarySelectorDialog
            dialog={dialog}
            accept={accept}
            initialCwd={options.initialCwd ?? null}
            keepOpen={options.keepOpen ?? false}
            onSelect={options.onSelect}
        />
    ))

    if (!options.onClose)
        return

    const onClose = options.onClose
    const unsubscribe = DialogSDK.subscribe(state => {
        if (state.dialogs.get(LIBRARY_SELECTOR_DIALOG_ID)?.isOpen)
            return

        unsubscribe()
        onClose()
    })
}

interface Props {
    dialog:     DialogSDK.TemplateProps
    accept:     readonly LibrarySelector.Accept[]
    initialCwd: Cwd
    keepOpen:   boolean
    onSelect:   (resource: Library.Resource.Base) => void
}

function LibrarySelectorDialog({ dialog, accept, initialCwd, keepOpen, onSelect }: Props) {
    const [cwd, setCwd] = useState<Cwd>(initialCwd)

    const current = LibrarySDK.useStore(state => (cwd ? state.resources[cwd] : undefined))

    const accepts = (type: Library.Resource.Type) => accept.includes(type) || accept.includes('any')

    function select(resource: Library.Resource.Base) {
        onSelect(resource)

        if (!keepOpen)
            DialogSDK.actions.pop(LIBRARY_SELECTOR_DIALOG_ID)
    }

    // Containers always open — the way to what's inside; only what may be chosen is enabled otherwise.
    const isItemDisabled = (resource: Library.Resource.Base) =>
        !Library.Resource.CONTAINERS.includes(resource.type) && !accepts(resource.type)

    return (
        <LibraryExplorer.Root storageKey='picker' cwd={cwd} setCwd={setCwd} onItemClick={select} isItemDisabled={isItemDisabled}>
            <DialogSDK.SplitTemplate
                {...dialog}
                // The sidebar unpadded: its tree scrolls edge to edge, its padding inside — so the scrollbar sits at the edge.
                className='h-[min(600px,calc(100vh-64px))]'
                sidebarClassName='flex w-64 shrink-0 flex-col gap-0 p-0'
                // The wizards' width, beside the 256px tree; narrower only when the window is.
                contentClassName='w-[min(720px,calc(100vw-256px-32px))] shrink-0'
                sidebarRenderer={() => (
                    <>
                        {/* Just the input: Tree.Header is the app sidebar's opaque band, not this translucent one. */}
                        <div className='shrink-0 px-2 pt-2 pb-1'>
                            <LibraryExplorer.Tree.SearchInput />
                        </div>
                        <div className='min-h-0 flex-1 overflow-y-auto'>
                            <LibraryExplorer.Tree className='px-0.5 pb-1' />
                        </div>
                    </>
                )}
            >
                <Dialog.Header className='p-2! border-b' >
                    <div className='flex items-center gap-2'>
                        <Dialog.Title className='text-sm'>{titleOf(accept)}</Dialog.Title>
                        <LibraryExplorer.View.SearchInput className='ml-auto w-48' />
                        <LibraryExplorer.View.ViewOptions />
                        <LibraryExplorer.View.CreateBtn />
                    </div>
                    <Dialog.Description className='sr-only'>
                        Open projects and folders to find what you need, then choose it.
                    </Dialog.Description>
                </Dialog.Header>

                <LibraryExplorer.View.Breadcrumbs className='px-2 pt-1' />

                <Dialog.Body className='flex-1'>
                    <LibraryExplorer.View />
                </Dialog.Body>

                <Dialog.Footer className='p-2!'>
                    <Dialog.Cancel>Cancel</Dialog.Cancel>
                    {current && accepts(current.type) && (
                        <Dialog.Action intent='primary' icon='folder-open' onClick={() => select(current)}>
                            Select “{current.name}”
                        </Dialog.Action>
                    )}
                </Dialog.Footer>
            </DialogSDK.SplitTemplate>
        </LibraryExplorer.Root>
    )
}
