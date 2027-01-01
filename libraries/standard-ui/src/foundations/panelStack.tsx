import { createContext, useLayoutEffect, useRef, useState, type ReactNode, type TransitionEvent } from 'react'
import { cn } from '../utils/cn'
import { AnimateDimensions } from './animateDimensions'

interface PushOptions {
    keepParentMounted?: boolean     // true unless said otherwise: the panel underneath stays as it was
}

interface PanelStackActions {
    push: (panel: ReactNode, options?: PushOptions) => void
    pop:  () => void
}

interface Panel {
    id:                number
    element:           ReactNode
    keepParentMounted: boolean
    opener:            Element | null       // focused again once the panel is popped
}

interface Stack {
    panels:   Panel[]       // on top of the children, which are level 0
    active:   number
    previous: number        // the level being slid away from, or the active one once that's done
}

interface Props {
    // The active panel's own size, or whatever the stack is given.
    width?:     'auto' | 'fill'
    height?:    'auto' | 'fill'
    className?: string
    children:   ReactNode
}



export const PanelStackContext = createContext<PanelStackActions>(null!)



/**
 * A panel, and the ones pushed on top of it, sliding in from the side. A pushed panel keeps the props it was pushed with.
 *
 *   const stack = use(PanelStackContext)
 *
 *   stack.push(<StagingPanel plan={plan} />)
 */
export function PanelStack({ width = 'fill', height = 'auto', className, children }: Props) {

    const [{ panels, active, previous }, setStack] = useState<Stack>({
        panels:   [],
        active:   0,
        previous: 0,
    })

    // Made once, so a pushed panel's callbacks can go on using them.
    const [actions] = useState<PanelStackActions>(() => ({

        push(element, { keepParentMounted = true } = {}) {
            const opener = document.activeElement

            setStack(({ panels, active }) => {
                const panel = {
                    id: (panels.at(-1)?.id ?? 0) + 1,
                    element,
                    keepParentMounted,
                    opener,
                }

                return {
                    panels:   [...panels.slice(0, active), panel],
                    active:   active + 1,
                    previous: active,
                }
            })
        },

        pop() {
            setStack(stack => {
                if (!stack.active)
                    return stack

                return {
                    panels:   stack.panels,
                    active:   stack.active - 1,
                    previous: stack.active,
                }
            })
        },
    }))

    const current = useRef<HTMLDivElement>(null)

    const fill     = height === 'fill'
    const fitWidth = width === 'auto'
    const sliding  = active !== previous

    function finishSlide() {
        setStack(({ panels, active }) => ({
            panels:   panels.slice(0, active),
            active,
            previous: active,
        }))
    }

    function handleTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
        if (event.target === event.currentTarget)
            finishSlide()
    }

    useLayoutEffect(() => {

        const panel = current.current

        if (!panel || active === previous)
            return

        // The popped panel is still there, sliding away.
        const opener = active < previous && panels[previous - 1].opener

        if (opener instanceof HTMLElement && panel.contains(opener))
            opener.focus({ preventScroll: true })
        else if (!panel.contains(document.activeElement))
            panel.focus({ preventScroll: true })

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            finishSlide()
    }, [active])

    function isMounted(level: number) {

        if (level === active || level === previous)
            return true

        // The panel at an index sits right on top of that level.
        return level < active && panels[level].keepParentMounted
    }

    const layers = [{ id: 0, element: children }, ...panels]

    return (
        <PanelStackContext value={actions}>
            {/* Only the active panel takes up room, so its size is the stack's. A panel can slide its own width, which
                is followed as it goes: the stack only slides from one panel to another. */}
            <AnimateDimensions
                width={fitWidth}
                height={!fill}
                className={cn(!sliding && 'transition-[height]', className)}
                contentClassName={cn('relative max-h-[inherit]', fill && 'h-full', fitWidth && 'max-w-[inherit]')}
            >
                {layers.map(({ id, element }, level) => isMounted(level) && (
                    <div
                        key={id}
                        ref={level === active ? current : undefined}
                        inert={level !== active}
                        tabIndex={-1}
                        className={cn(
                            'flex max-h-[inherit] flex-col outline-none transition-transform duration-200 ease-out',
                            'motion-reduce:transition-none',
                            fill ? 'h-full' : 'overflow-y-auto',
                            fitWidth ? 'w-max max-w-[inherit]' : 'w-full',
                            level !== active && 'absolute top-0 left-0',
                            level < active && '-translate-x-full',
                            level > active && 'translate-x-full',
                            level === active && previous < active && 'starting:translate-x-full',
                            level === active && previous > active && 'starting:-translate-x-full',
                        )}
                        onTransitionEnd={level === previous ? handleTransitionEnd : undefined}
                    >
                        {element}
                    </div>
                ))}
            </AnimateDimensions>
        </PanelStackContext>
    )
}
