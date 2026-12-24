import { useEditorState } from '@tiptap/react'
import type { ReactNode } from 'react'
import { Constellation, Mediaset, type Dossier } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Select } from '@quarry/standard-ui/foundations/select'
import { FolderFrontIllustration } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Glyph } from '@/AppKit/glyph/Glyph'
import { constellationApp } from '@/apps/constellation/definition'
import { mediasetsApp } from '@/apps/mediasets/definition'
import { ontologyStudioApp } from '@/apps/ontology-studio/definition'
import { Overlay } from '@/components/overlay'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { createMediaFigure } from '@/SDKs/DossierSDK/ui/figures/MediaFigure'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { clearFormatting, marks } from './formatting'

const fonts = ['Geist', 'Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New']
const sizes = ['10', '12', '14', '16', '18', '20', '24', '28', '32', '36', '48', '60', '72']
const lines = ['1', '1.15', '1.5', '2', '2.5', '3']

const colors = {
    Blue:   'var(--color-blue-500)',
    Green:  'var(--color-emerald-500)',
    Red:    'var(--color-red-500)',
    Purple: 'var(--color-violet-500)',
    Orange: 'var(--color-orange-500)',
    Gray:   'var(--color-slate-500)',
}

const alignment = {
    left:    'Align left',
    center:  'Center',
    right:   'Align right',
    justify: 'Justify',
}

const headings = [1, 2, 3] as const

const headingSizes: Record<number, string> = {
    1: '32',
    2: '24',
    3: '20',
}

const tile = 'h-13 w-20 flex-col gap-0 border border-border px-1'

interface GroupProps {
    label:    string
    children: ReactNode
}

interface PickerProps {
    label:    string
    value:    string
    choices:  string[]
    onChange: (value: string) => void
}

interface InsertionProps {
    name:      string
    title:     string
    className: string
    children:  ReactNode
    disabled:  boolean
    onClick:   () => void
}

interface StyleProps {
    name:      string
    className: string
    active:    boolean
    apply:     () => void
}



function Picker({ label, value, choices, onChange }: PickerProps) {
    return (
        <Select.Root value={value} onValueChange={onChange}>
            <Select.Trigger size='xs' aria-label={label}>
                <Select.Value>{value}</Select.Value>
            </Select.Trigger>
            <Select.Content>
                {choices.map(choice => (
                    <Select.Item key={choice} value={choice}>{choice}</Select.Item>
                ))}
            </Select.Content>
        </Select.Root>
    )
}



function Group({ label, children }: GroupProps) {
    return (
        <div role='group' aria-label={label} className='flex shrink-0 flex-col items-center gap-1 px-3'>
            <div className='flex h-13 w-full items-center gap-1'>
                {children}
            </div>
            <span className='text-[11px] leading-3 text-muted-foreground'>{label}</span>
        </div>
    )
}



function Style({ name, className, active, apply }: StyleProps) {
    return (
        <Button
            variant='minimal'
            aria-pressed={active}
            aria-label={name}
            onMouseDown={event => event.preventDefault()}
            onClick={apply}
            className={cn(
                tile,
                active && 'border-primary bg-primary/5 ring-1 ring-inset ring-primary',
            )}
        >
            <span className={cn('leading-6', className)}>AaBb</span>
            <span className='text-[11px] font-normal'>{name}</span>
        </Button>
    )
}



function Insertion({ name, title, className, children, disabled, onClick }: InsertionProps) {
    return (
        <Button
            variant='minimal'
            title={title}
            disabled={disabled}
            onMouseDown={event => event.preventDefault()}
            onClick={onClick}
            className={cn(tile, '[&_svg]:size-6!', className)}
        >
            {children}
            <span className='text-[11px] font-normal'>{name}</span>
        </Button>
    )
}



export function Ribbon() {

    const editor = DossierSDK.runtime.editor!

    const state = useEditorState({
        editor,
        selector: ({ editor }) => {
            const text      = editor.getAttributes('textStyle')
            const paragraph = editor.getAttributes('paragraph')
            const heading   = editor.getAttributes('heading')
            const size      = headingSizes[heading.level] ?? '16'

            const activeMarks = new Set<string>()

            for (const mark of Object.keys(marks)) {
                if (editor.isActive(mark))
                    activeMarks.add(mark)
            }

            return {
                font:      text.fontFamily || 'Geist',
                size:      text.fontSize?.replace('px', '') || size,
                spacing:   text.lineHeight || '1.5',
                marks:     activeMarks,
                alignment: heading.textAlign || paragraph.textAlign || 'left',
                heading:   heading.level,
                quote:     editor.isActive('blockquote'),
                code:      editor.isActive('codeBlock'),
                bullets:   editor.isActive('bulletList'),
                numbered:  editor.isActive('orderedList'),
            }
        },
    })

    // The space after it lets the sentence go on.
    function insert(mention: Dossier.Document.Mention) {
        editor
            .chain()
            .focus()
            .insertContent([mention, { type: 'text', text: ' ' }])
            .run()
    }

    // From another figure's caption, where a new one leaves the cursor, it goes after that figure.
    function insertFigure(figure: Dossier.Document.Figure) {

        const { from, to, $from } = editor.state.selection

        const position = $from.parent.type.name === 'caption'
            ? $from.after(-1)
            : { from, to }

        editor.chain().focus().insertContentAt(position, figure).run()
    }

    function insertObject() {
        OntologySDK.dialogs.object.openSelector({
            multiple:    false,
            actionLabel: 'Insert',
            onSelect:    ({ rid }) => insert({
                type:  'objectMention',
                attrs: { rid },
            }),
        })
    }

    function insertResource() {
        LibrarySDK.dialogs.resource.openSelector({
            accept:   'any',
            onSelect: ({ rid }) => insert({
                type:  'resourceMention',
                attrs: { rid },
            }),
        })
    }

    function insertConstellation() {
        LibrarySDK.dialogs.resource.openSelector({
            accept:   'constellation',
            onSelect: ({ rid, name }) => insertFigure({
                type:    'constellationFigure',
                attrs:   { rid: Constellation.Rid.parse(rid) },
                content: [{
                    type:    'caption',
                    content: [{ type: 'text', text: name }],
                }],
            }),
        })
    }

    function insertMedia() {
        LibrarySDK.dialogs.resource.openSelector({
            accept:   'mediaset',
            keepOpen: true,
            onSelect: ({ rid, name }) => insertMediaFrom({
                rid: Mediaset.Rid.parse(rid),
                name,
            }),
        })
    }

    // What a reader should see goes on the page. Any other file is named in the sentence.
    function insertMediaFrom(mediaset: Pick<Mediaset, 'rid' | 'name'>) {
        MediasetsSDK.dialogs.item.openSelector({
            mediaset,
            actionLabel: 'Insert',
            onSelect:    ({ item, page }) => {
                DialogSDK.actions.popAll()

                if (page !== null || item.metadata.mimeType.startsWith('image/')) {
                    insertFigure(createMediaFigure(item, page))
                    return
                }

                insert({
                    type:  'mediaMention',
                    attrs: { itemRid: item.rid },
                })
            },
        })
    }

    return (
        <Overlay.Panel
            role='toolbar'
            aria-label='Formatting'
            className='mb-2 flex w-full shrink-0 divide-x overflow-x-auto rounded-lg py-2 shadow-md'
        >
            <Group label='Font'>
                <div className='flex flex-col gap-1'>
                    <div className='grid grid-cols-[7.5rem_3.5rem_auto] gap-1'>
                        <Picker
                            label='Font family'
                            value={state.font}
                            choices={fonts}
                            onChange={font => editor.chain().focus().setFontFamily(font).run()}
                        />
                        <Picker
                            label='Font size'
                            value={state.size}
                            choices={sizes}
                            onChange={size => editor.chain().focus().setFontSize(`${size}px`).run()}
                        />
                        <Button
                            variant='minimal'
                            size='icon-xs'
                            icon='eraser'
                            title='Clear formatting'
                            onClick={() => clearFormatting(editor)}
                        />
                    </div>
                    <div className='flex justify-between'>
                        {Object.entries(marks).map(([mark, { label, icon }]) => (
                            <Button
                                key={mark}
                                variant='minimal'
                                size='icon-xs'
                                icon={icon}
                                title={label}
                                aria-label={label}
                                active={state.marks.has(mark)}
                                onMouseDown={event => event.preventDefault()}
                                onClick={() => editor.chain().focus().toggleMark(mark).run()}
                            />
                        ))}
                        <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                                <Button variant='minimal' size='xs' icon='font' endIcon='chevron-down' title='Text color' />
                            </DropdownMenu.Trigger>
                            <DropdownMenu.Content onCloseAutoFocus={event => event.preventDefault()}>
                                <DropdownMenu.Item onSelect={() => editor.chain().focus().unsetColor().run()}>
                                    Automatic
                                </DropdownMenu.Item>
                                {Object.entries(colors).map(([label, color]) => (
                                    <DropdownMenu.Item
                                        key={label}
                                        onSelect={() => editor.chain().focus().setColor(color).run()}
                                    >
                                        <span className='size-3 rounded-sm' style={{ backgroundColor: color }} />
                                        {label}
                                    </DropdownMenu.Item>
                                ))}
                            </DropdownMenu.Content>
                        </DropdownMenu.Root>
                    </div>
                </div>
            </Group>

            <Group label='Paragraph'>
                <div className='flex flex-col gap-1'>
                    <div className='flex gap-1'>
                        <Button
                            variant='minimal'
                            size='icon-xs'
                            icon='list'
                            title='Bulleted list'
                            active={state.bullets}
                            onClick={() => editor.chain().focus().toggleBulletList().run()}
                        />
                        <Button
                            variant='minimal'
                            size='icon-xs'
                            icon='numbered-list'
                            title='Numbered list'
                            active={state.numbered}
                            onClick={() => editor.chain().focus().toggleOrderedList().run()}
                        />
                        <Picker
                            label='Line spacing'
                            value={state.spacing}
                            choices={lines}
                            onChange={height => editor.chain().focus().setLineHeight(height).run()}
                        />
                    </div>
                    <div className='flex justify-between'>
                        {Object.entries(alignment).map(([value, label]) => (
                            <Button
                                key={value}
                                variant='minimal'
                                size='icon-xs'
                                icon={`align-${value}`}
                                title={label}
                                active={state.alignment === value}
                                onClick={() => editor.chain().focus().setTextAlign(value).run()}
                            />
                        ))}
                    </div>
                </div>
            </Group>

            <Group label='Styles'>
                <Style
                    name='Normal'
                    className='text-sm font-normal'
                    active={!state.heading && !state.quote && !state.code}
                    apply={() => clearFormatting(editor)}
                />
                {headings.map(level => (
                    <Style
                        key={level}
                        name={`Heading ${level}`}
                        className={cn(
                            'font-semibold',
                            level === 1 && 'text-xl',
                            level === 2 && 'text-lg',
                            level === 3 && 'text-base',
                        )}
                        active={state.heading === level}
                        apply={() => editor.chain().focus().setHeading({ level }).run()}
                    />
                ))}
                <Style
                    name='Quote'
                    className='font-serif italic'
                    active={state.quote}
                    apply={() => editor.chain().focus().toggleBlockquote().run()}
                />
                <Style
                    name='Code'
                    className='font-mono'
                    active={state.code}
                    apply={() => editor.chain().focus().toggleCodeBlock().run()}
                />
            </Group>

            <Group label='Insert'>
                <Insertion
                    name='Object'
                    title='Mention an object from the ontology'
                    className='border-blue-500/30 bg-blue-500/15 hover:bg-blue-500/25'
                    disabled={state.code}
                    onClick={insertObject}
                >
                    <Glyph glyph={ontologyStudioApp.glyph} size={24} bare />
                </Insertion>
                <Insertion
                    name='Resource'
                    title='Mention anything in the Library'
                    className='border-amber-400/30 bg-amber-400/15 hover:bg-amber-400/25'
                    disabled={state.code}
                    onClick={insertResource}
                >
                    <FolderFrontIllustration />
                </Insertion>
                <Insertion
                    name='Media'
                    title='Show an image or a page of a document, or mention a file'
                    className='border-violet-500/30 bg-violet-500/15 hover:bg-violet-500/25'
                    disabled={state.code}
                    onClick={insertMedia}
                >
                    <Glyph glyph={mediasetsApp.glyph} size={24} bare />
                </Insertion>
                <Insertion
                    name='Constellation'
                    title='Show a saved graph'
                    className='border-blue-500/30 bg-blue-500/15 hover:bg-blue-500/25'
                    disabled={state.code}
                    onClick={insertConstellation}
                >
                    <Glyph glyph={constellationApp.glyph} size={24} bare />
                </Insertion>
            </Group>
        </Overlay.Panel>
    )
}
