import { useEditorState } from '@tiptap/react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { clearFormatting, marks } from './formatting'

const saveLabels = {
    saved:    'Saved',
    edited:   'Unsaved changes',
    saving:   'Saving…',
    failed:   'Save failed',
    conflict: 'Not saved',
}



export function DossierNav() {

    const app = App.useApp()

    const { rid, canWrite, status } = DossierSDK.useStore(state => ({
        rid:      state.dossier!.rid,
        canWrite: state.dossier!.canWrite,
        status:   state.dossier!.status,
    }))

    const { reading, outline, ribbon, exporting } = DossierSDK.useStore(state => state.dossier!.view)

    const editor = DossierSDK.runtime.editor!

    const { canUndo, canRedo } = useEditorState({
        editor,
        selector: ({ editor }) => ({
            canUndo: editor.can().undo(),
            canRedo: editor.can().redo(),
        }),
    })

    const undo = () => editor.chain().focus().undo().run()
    const redo = () => editor.chain().focus().redo().run()

    return (
        <App.Nav>
            <App.Nav.Start>
                <App.Nav.Icon glyph={app.glyph} />
                <App.Nav.Rows>
                    <ResourceBreadcrumbs rid={rid} />
                    <App.Nav.Menubar>
                        <Menubar.Menu>
                            <Menubar.Trigger>File</Menubar.Trigger>
                            <Menubar.Content>
                                <Menubar.Item onSelect={() => DossierSDK.dialogs.dossier.openCreate()}>
                                    <Icon name='git-repo' />
                                    New dossier…
                                </Menubar.Item>
                                <Menubar.Item
                                    disabled={!canWrite || status === 'saved' || status === 'saving' || status === 'conflict'}
                                    onSelect={() => void DossierSDK.actions.flush()}
                                >
                                    <Icon name='floppy-disk' />
                                    Save
                                    <Menubar.Shortcut>⌘S</Menubar.Shortcut>
                                </Menubar.Item>
                                <Menubar.Separator />
                                <Menubar.Item
                                    disabled={exporting}
                                    onSelect={() => DossierSDK.actions.view.setExporting(true)}
                                >
                                    <Icon name='export' />
                                    Export as PDF…
                                    <Menubar.Shortcut>⌘P</Menubar.Shortcut>
                                </Menubar.Item>
                            </Menubar.Content>
                        </Menubar.Menu>

                        <Menubar.Menu>
                            <Menubar.Trigger>Edit</Menubar.Trigger>
                            <Menubar.Content>
                                <Menubar.Item disabled={reading || !canUndo} onSelect={undo}>
                                    <Icon name='undo' />
                                    Undo
                                    <Menubar.Shortcut>⌘Z</Menubar.Shortcut>
                                </Menubar.Item>
                                <Menubar.Item disabled={reading || !canRedo} onSelect={redo}>
                                    <Icon name='redo' />
                                    Redo
                                    <Menubar.Shortcut>⇧⌘Z</Menubar.Shortcut>
                                </Menubar.Item>
                                <Menubar.Separator />
                                <Menubar.Item onSelect={() => editor.chain().focus().selectAll().run()}>
                                    Select all
                                    <Menubar.Shortcut>⌘A</Menubar.Shortcut>
                                </Menubar.Item>
                            </Menubar.Content>
                        </Menubar.Menu>

                        {!reading && (
                            <Menubar.Menu>
                                <Menubar.Trigger>Format</Menubar.Trigger>
                                <Menubar.Content>
                                    {Object.entries(marks).map(([mark, { label, icon }]) => (
                                        <Menubar.Item
                                            key={mark}
                                            onSelect={() => editor.chain().focus().toggleMark(mark).run()}
                                        >
                                            <Icon name={icon} />
                                            {label}
                                        </Menubar.Item>
                                    ))}
                                    <Menubar.Separator />
                                    <Menubar.Item onSelect={() => clearFormatting(editor)}>
                                        <Icon name='eraser' />
                                        Clear formatting
                                    </Menubar.Item>
                                </Menubar.Content>
                            </Menubar.Menu>
                        )}

                        <Menubar.Menu>
                            <Menubar.Trigger>View</Menubar.Trigger>
                            <Menubar.Content>
                                <Menubar.CheckboxItem
                                    checked={outline}
                                    onCheckedChange={() => DossierSDK.actions.view.toggleOutline()}
                                >
                                    Document outline
                                </Menubar.CheckboxItem>
                                <Menubar.CheckboxItem
                                    checked={ribbon}
                                    disabled={reading}
                                    onCheckedChange={() => DossierSDK.actions.view.toggleRibbon()}
                                >
                                    Formatting ribbon
                                </Menubar.CheckboxItem>
                                <Menubar.CheckboxItem
                                    checked={reading}
                                    disabled={!canWrite}
                                    onCheckedChange={checked => DossierSDK.actions.view.setReading(checked)}
                                >
                                    Reading mode
                                </Menubar.CheckboxItem>
                            </Menubar.Content>
                        </Menubar.Menu>
                    </App.Nav.Menubar>
                </App.Nav.Rows>
            </App.Nav.Start>

            <App.Nav.End>
                {(canWrite || exporting) && (
                    <span role='status' className='type-secondary hidden sm:inline'>
                        {exporting ? 'Preparing PDF…' : saveLabels[status]}
                    </span>
                )}

                {!reading && (
                    <div className='hidden sm:flex'>
                        <Button variant='minimal' icon='undo' title='Undo' disabled={!canUndo} onClick={undo} />
                        <Button variant='minimal' icon='redo' title='Redo' disabled={!canRedo} onClick={redo} />
                    </div>
                )}

                {canWrite ? (
                    <Tabs.Root
                        value={reading ? 'read' : 'edit'}
                        onValueChange={mode => DossierSDK.actions.view.setReading(mode === 'read')}
                    >
                        <Tabs.List variant='accent' size='sm' aria-label='Document mode'>
                            <Tabs.Trigger value='edit' className='gap-1.5'>
                                <Icon name='edit' size={14} />
                                Edit
                            </Tabs.Trigger>
                            <Tabs.Trigger value='read' className='gap-1.5'>
                                <Icon name='eye-open' size={14} />
                                Read
                            </Tabs.Trigger>
                        </Tabs.List>
                    </Tabs.Root>
                ) : (
                    <span className='type-secondary'>Read only</span>
                )}
            </App.Nav.End>
        </App.Nav>
    )
}
