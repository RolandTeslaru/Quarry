import { type Editor, useEditorState } from '@tiptap/react'
import type { ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Select } from '@quarry/standard-ui/foundations/select'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Overlay } from '@/components/overlay'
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
                'h-13 w-20 flex-col gap-0 border border-border px-1',
                active && 'border-primary bg-primary/5 ring-1 ring-inset ring-primary',
            )}
        >
            <span className={cn('leading-6', className)}>AaBb</span>
            <span className='text-[11px] font-normal'>{name}</span>
        </Button>
    )
}



export function Ribbon({ editor }: { editor: Editor }) {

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
        </Overlay.Panel>
    )
}
