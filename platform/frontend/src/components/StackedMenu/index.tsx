import {
    createContext,
    use,
    useEffect,
    useRef,
    useState,
    type MouseEvent,
    type PointerEvent,
    type ReactElement,
    type ReactNode,
    type RefObject,
} from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { PanelStack, PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { errorMessage } from '@/SDKs/api'

interface StackedValue {
    close: () => void

    // Goes back one panel. Null on the first, where Escape closes instead.
    back: RefObject<(() => void) | null>
}

export const StackedContext = createContext<StackedValue>(null!)



function Stack({ close, back, children }: StackedValue & { children: ReactNode }) {
    return (
        <StackedContext value={{ close, back }}>
            <PanelStack width='auto' className='max-h-[min(24rem,80vh)] max-w-[calc(100vw-1.5rem)] rounded-[inherit]'>
                {children}
            </PanelStack>
        </StackedContext>
    )
}



// The parts both menus have, from the one these are in: a list of items can then be shown in either.
type Menu = Pick<typeof DropdownMenu, 'Item' | 'Sub' | 'SubTrigger' | 'SubContent' | 'Separator'>

export const MenuContext = createContext<Menu>(DropdownMenu)



interface SurfaceProps {
    // Only for a caller that decides when it's open. Otherwise it keeps that itself.
    open?:         boolean
    onOpenChange?: (open: boolean) => void
}



function useSurface({ open: controlled, onOpenChange }: SurfaceProps) {

    const [open, setOpen] = useState(false)

    const back = useRef<(() => void) | null>(null)

    function handleOpenChange(next: boolean) {
        setOpen(next)

        if (onOpenChange)
            onOpenChange(next)
    }

    // Goes back a panel. On the first one, it closes.
    function handleEscape(event: KeyboardEvent) {
        if (!back.current)
            return

        event.preventDefault()
        back.current()
    }

    return {
        open:  controlled ?? open,
        close: () => handleOpenChange(false),
        back,
        handleOpenChange,
        handleEscape,
    }
}



interface TriggeredProps extends SurfaceProps {
    trigger:  ReactElement
    children: ReactNode

    // Which edge of the trigger it lines up with.
    align?: 'start' | 'center' | 'end'
}



// A dropdown whose items can slide to a panel in the same place.
export function StackedDropdownMenu({ trigger, align = 'start', children, ...surface }: TriggeredProps) {

    const { open, close, back, handleOpenChange, handleEscape } = useSurface(surface)

    return (
        <DropdownMenu.Root open={open} onOpenChange={handleOpenChange}>
            <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
            <DropdownMenu.Content align={align} className='p-0' onEscapeKeyDown={handleEscape}>
                <Stack close={close} back={back}>
                    <div className='min-w-52 p-1'>{children}</div>
                </Stack>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}



interface StackedContextMenuProps extends SurfaceProps {
    items: ReactNode

    // What's right-clicked, as one element.
    children: ReactElement

    // Before it opens. Prevent the event to leave it closed.
    onContextMenu?: (event: MouseEvent) => void
}



// The same on a right click.
export function StackedContextMenu({ items, onContextMenu, children, ...surface }: StackedContextMenuProps) {

    const { open, close, back, handleOpenChange, handleEscape } = useSurface(surface)

    return (
        <ContextMenu.Root open={open} onOpenChange={handleOpenChange}>
            <ContextMenu.Trigger asChild onContextMenu={onContextMenu}>{children}</ContextMenu.Trigger>
            <ContextMenu.Content className='overflow-hidden p-0' onEscapeKeyDown={handleEscape}>
                <MenuContext value={ContextMenu}>
                    <Stack close={close} back={back}>
                        <div className='min-w-52 p-1'>{items}</div>
                    </Stack>
                </MenuContext>
            </ContextMenu.Content>
        </ContextMenu.Root>
    )
}



export function StackedPopover({ trigger, align = 'start', children, ...surface }: TriggeredProps) {

    const { open, close, back, handleOpenChange, handleEscape } = useSurface(surface)

    return (
        <Popover.Root open={open} onOpenChange={handleOpenChange}>
            <Popover.Trigger asChild>{trigger}</Popover.Trigger>
            <Popover.Content align={align} className='p-0' onEscapeKeyDown={handleEscape}>
                <Stack close={close} back={back}>{children}</Stack>
            </Popover.Content>
        </Popover.Root>
    )
}



interface PanelItemProps {
    icon:     IconName
    variant?: 'default' | 'destructive'
    panel:    ReactNode
    children: ReactNode
}



// Slides to a panel, where an ordinary item would act and close the menu.
export function PanelItem({ icon, variant, panel, children }: PanelItemProps) {

    const Menu  = use(MenuContext)
    const stack = use(PanelStackContext)

    function handleSelect(event: Event) {
        event.preventDefault()
        stack.push(panel)
    }

    // The item slides away from under the pointer. The menu would take the focus back, out of the panel.
    function handlePointerLeave(event: PointerEvent<HTMLElement>) {
        if (event.currentTarget.closest('[inert]'))
            event.preventDefault()
    }

    return (
        <Menu.Item variant={variant} onSelect={handleSelect} onPointerLeave={handlePointerLeave}>
            <Icon name={icon} />
            {children}
        </Menu.Item>
    )
}



interface PanelProps {
    // With the way back. Left out by a question, where Cancel goes back.
    title?:     ReactNode

    // Goes back a panel, unless there's nothing to go back to.
    onBack?:    () => void
    className?: string
    children:   ReactNode
}



// A panel in a menu or a popover.
export function Panel({ title, onBack, className, children }: PanelProps) {

    const stack    = use(PanelStackContext)
    const { back } = use(StackedContext)

    const goBack = onBack ?? stack.pop

    useEffect(() => {
        const previous = back.current
        back.current = goBack

        return () => {
            back.current = previous
        }
    }, [back, goBack])

    return (
        // The menu would take letters to jump between its items, and Tab to do nothing.
        <section className={cn('flex min-h-0 w-90 flex-col', className)} onKeyDown={event => event.stopPropagation()}>
            {title && (
                <header className='flex shrink-0 items-start gap-0.5 pt-1 pr-2 pl-0.5'>
                    <Button variant='minimal' size='icon-sm' icon='chevron-left' aria-label='Back' onClick={goBack} />
                    <h3 className='min-w-0 flex-1 py-1 text-sm font-medium wrap-anywhere'>{title}</h3>
                </header>
            )}

            {children}
        </section>
    )
}



// One line, where a page has room for an ErrorNotice.
export function PanelError({ error }: { error: unknown }) {
    if (!error)
        return null

    return <p role='alert' className='type-secondary mt-1 text-destructive'>{errorMessage(error)}</p>
}
