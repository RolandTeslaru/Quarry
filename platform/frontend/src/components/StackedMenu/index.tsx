import { createContext, use, useEffect, useRef, type PointerEvent, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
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



interface SurfaceProps {
    open:         boolean
    onOpenChange: (open: boolean) => void
    trigger:      ReactElement
    children:     ReactNode
}

interface StackedMenuProps extends SurfaceProps {
    // For a right click: opens there instead of at the trigger, which is then only an anchor.
    atPointer?: boolean
}



// A menu whose items can slide to a panel in the same place.
export function StackedMenu({ open, onOpenChange, trigger, atPointer = false, children }: StackedMenuProps) {

    const back = useRef<(() => void) | null>(null)

    function handleEscape(event: KeyboardEvent) {
        if (!back.current)
            return

        event.preventDefault()
        back.current()
    }

    return (
        <DropdownMenu.Root open={open} onOpenChange={onOpenChange}>
            <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
            <DropdownMenu.Content align='start' pointer={!atPointer} className='p-0' onEscapeKeyDown={handleEscape}>
                <Stack close={() => onOpenChange(false)} back={back}>
                    <div className='min-w-52 p-1'>{children}</div>
                </Stack>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}



interface StackedPopoverProps extends SurfaceProps {
    // Which edge of the trigger it lines up with.
    align?: 'start' | 'center' | 'end'
}



export function StackedPopover({ open, onOpenChange, trigger, align = 'start', children }: StackedPopoverProps) {

    const back = useRef<(() => void) | null>(null)

    function handleEscape(event: KeyboardEvent) {
        if (!back.current)
            return

        event.preventDefault()
        back.current()
    }

    return (
        <Popover.Root open={open} onOpenChange={onOpenChange}>
            <Popover.Trigger asChild>{trigger}</Popover.Trigger>
            <Popover.Content align={align} className='p-0' onEscapeKeyDown={handleEscape}>
                <Stack close={() => onOpenChange(false)} back={back}>{children}</Stack>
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
        <DropdownMenu.Item variant={variant} onSelect={handleSelect} onPointerLeave={handlePointerLeave}>
            <Icon name={icon} />
            {children}
        </DropdownMenu.Item>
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
