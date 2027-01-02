import { createContext, use, type ComponentProps, type ReactNode } from 'react'
import { Button as ButtonPrimitive } from '@quarry/standard-ui/foundations/button'
import { ButtonGroup } from '@quarry/standard-ui/foundations/button-group'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Select as SelectPrimitive } from '@quarry/standard-ui/foundations/select'
import type { IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'

// Whether the tools are in the nav, each with its name beside its icon, instead of underneath.
const InlineContext = createContext(false)

interface RootProps extends ComponentProps<'div'> {
    inline?: boolean
}

/**
 * A row of tools, each tool or group of tools named underneath: at the top of the content area, under
 * the nav, straight on the background (no panel). It takes the content's grid area, so it's for a page
 * whose content is its background (a canvas), not one with `App.Content`.
 *
 * `inline` is for inside an `App.Float.Nav`: names beside the icons, which go when the header is too narrow.
 */
function Root({ inline = false, className, ...props }: RootProps) {
    return (
        <InlineContext value={inline}>
            <div
                role='toolbar'
                data-slot='app-toolbar'
                className={cn(
                    inline && 'flex shrink-0 gap-0.5 self-stretch border-l p-1',
                    !inline && 'flex items-start gap-1 self-start justify-self-start px-1.5 pt-1.5 pb-1 [grid-area:content]',
                    className,
                )}
                {...props}
            />
        </InlineContext>
    )
}

/** Between tools that don't go together, in an `inline` toolbar. */
function Separator() {
    return <div role='separator' aria-orientation='vertical' className='mx-1 h-5 self-center border-l' />
}

interface GroupProps {
    label:     string
    className?: string
    children:  ReactNode
}

/** Tools that go together (undo and redo): their buttons joined into one control, one name underneath. Inline, only icons. */
function Group({ label, className, children }: GroupProps) {

    const inline = use(InlineContext)

    if (inline)
        return (
            <div role='group' data-slot='app-toolbar-group' aria-label={label} className={cn('flex gap-0.5', className)}>
                {children}
            </div>
        )

    return (
        <div data-slot='app-toolbar-group' className={cn('flex flex-col items-center gap-0.5 px-1', className)}>
            <ButtonGroup aria-label={label}>
                {children}
            </ButtonGroup>
            <span className='text-[11px] whitespace-nowrap text-muted-foreground'>{label}</span>
        </div>
    )
}

interface ButtonProps {
    icon:      IconName
    /** Its name, for screen readers: what shows is the group's name, or the item's. */
    label:     string
    active?:   boolean
    disabled?: boolean
    onClick:   () => void
}

/**
 * One button in a `Group`: just its icon. Solid, so each tool is a tile of its own on the canvas behind;
 * a toggle that's on is filled with the primary colour.
 */
function Button({ icon, label, active, disabled, onClick }: ButtonProps) {

    const inline = use(InlineContext)

    if (inline)
        return (
            <ButtonPrimitive
                variant='minimal' size='icon' icon={icon} title={label} className='h-full w-9'
                aria-label={label}
                aria-pressed={active}
                active={active}
                disabled={disabled}
                onClick={onClick}
            />
        )

    return (
        <ButtonPrimitive
            variant='solid'
            intent={active ? 'primary' : 'none'}
            size='icon'
            icon={icon}
            aria-label={label}
            aria-pressed={active}
            disabled={disabled}
            onClick={onClick}
        />
    )
}

/** One tool on its own: its button, its name underneath. */
function Item(props: ButtonProps) {

    const inline = use(InlineContext)

    if (inline) {
        const { icon, label, active, disabled, onClick } = props

        return (
            <ButtonPrimitive
                variant='minimal' icon={icon} className='relative h-full'
                aria-label={label}
                aria-pressed={active}
                active={active}
                disabled={disabled}
                onClick={onClick}
            >
                <InlineLabel>{label}</InlineLabel>
            </ButtonPrimitive>
        )
    }

    return (
        <Group label={props.label}>
            <Button {...props} />
        </Group>
    )
}

interface MenuProps {
    icon:      IconName
    label:     string
    disabled?: boolean
    /** The menu's `DropdownMenu.Item`s. */
    children:  ReactNode
}

/** One tool with several ways to use it: its button opens a menu of them. */
function Menu({ icon, label, disabled, children }: MenuProps) {

    const inline = use(InlineContext)

    let trigger = <ButtonPrimitive variant='solid' size='icon' icon={icon} aria-label={label} disabled={disabled} />

    if (inline)
        trigger = (
            <ButtonPrimitive
                variant='minimal' icon={icon} endIcon='caret-down' className='relative h-full'
                aria-label={label}
                disabled={disabled}
            >
                <InlineLabel>{label}</InlineLabel>
            </ButtonPrimitive>
        )

    return (
        <Group label={label}>
            <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
                <DropdownMenu.Content align='start'>
                    {children}
                </DropdownMenu.Content>
            </DropdownMenu.Root>
        </Group>
    )
}

/** Gone when the header is too narrow for the names. They show on hover then. */
function InlineLabel({ children }: { children: string }) {
    return (
        <>
            <span className='@max-[66rem]/header:hidden'>{children}</span>
            <span title={children} className='absolute inset-0 hidden @max-[66rem]/header:block' />
        </>
    )
}

interface SelectOption {
    value: string
    label: string
}

interface SelectProps {
    /** Its name, for screen readers: what shows is the group's name. */
    label:         string
    value:         string
    options:       SelectOption[]
    onValueChange: (value: string) => void
}

/** A dropdown in a `Group`, for a tool with more values than buttons would fit: shows the chosen one. */
function Select({ label, value, options, onValueChange }: SelectProps) {
    return (
        <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
            <SelectPrimitive.Trigger size='default' aria-label={label}>
                <SelectPrimitive.Value />
            </SelectPrimitive.Trigger>
            <SelectPrimitive.Content>
                {options.map(option => (
                    <SelectPrimitive.Item key={option.value} value={option.value}>
                        {option.label}
                    </SelectPrimitive.Item>
                ))}
            </SelectPrimitive.Content>
        </SelectPrimitive.Root>
    )
}

export const Toolbar = {
    Root,
    Separator,
    Group,
    Item,
    Button,
    Menu,
    Select,
}
