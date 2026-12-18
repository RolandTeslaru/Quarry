import { useLayoutEffect, useRef, useState, type ComponentType, type ReactNode, type TransitionEvent } from 'react'
import { cn } from '../utils/cn'
import { Button } from './button'

export interface PanelActions {
    openPanel:  (panel: Panel) => void
    closePanel: () => void
}

export interface Panel {
    title?:      ReactNode
    renderPanel: ComponentType<PanelActions>
}

interface UncontrolledProps {
    initialPanel:     Panel
    showPanelHeader?: boolean
}

interface ControlledProps {
    activeIndex: number
    renderPanel: (index: number) => ReactNode
}

export type PanelStackProps = (UncontrolledProps | ControlledProps) & {
    height?:    'auto' | 'fill'
    className?: string
}



export function PanelStack(props: PanelStackProps) {

    const controlled = 'activeIndex' in props

    const [panels, setPanels]     = useState<Panel[]>(() => controlled ? [] : [props.initialPanel])
    const [position, setPosition] = useState(0)

    const active = controlled ? props.activeIndex : position
    const fill   = props.height === 'fill'

    const viewport = useRef<HTMLDivElement>(null)
    const current  = useRef<HTMLDivElement>(null)
    const openers  = useRef<(Element | null)[]>([])

    // A jump slides directly between two panels, even when their indices are several steps apart.
    const [visible, setVisible] = useState([active])
    const previous              = visible[0]
    const latest                = visible[visible.length - 1]

    if (active !== latest)
        setVisible([latest, active])

    function openPanel(panel: Panel) {

        openers.current.push(document.activeElement)

        setPanels([...panels.slice(0, active + 1), panel])
        setPosition(active + 1)
    }

    function closePanel() {
        if (active > 0)
            setPosition(active - 1)
    }

    function finishSlide() {
        if (!controlled && active < panels.length - 1)
            setPanels(panels.slice(0, active + 1))

        setVisible([active])
    }

    function handleTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
        if (event.target === event.currentTarget)
            finishSlide()
    }

    useLayoutEffect(() => {

        const panel = current.current

        if (!panel)
            return

        if (active < openers.current.length) {
            const opener = openers.current.pop()

            if (opener instanceof HTMLElement)
                opener.focus({ preventScroll: true })
        } else if (active !== previous && !panel.contains(document.activeElement)) {
            panel.focus({ preventScroll: true })
        }

        if (active !== previous && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            finishSlide()

        const container = viewport.current

        if (!container || fill)
            return

        const resize = () => {
            container.style.height = `${panel.offsetHeight}px`
        }

        resize()

        const observer = new ResizeObserver(resize)
        observer.observe(panel)

        return () => observer.disconnect()
    }, [active, fill])

    function renderPanel(index: number) {

        if (controlled)
            return props.renderPanel(index)

        const { title, renderPanel: RenderPanel } = panels[index]

        return (
            <>
                {props.showPanelHeader !== false && (index > 0 || title) && (
                    <div className='flex shrink-0 items-center gap-1 px-2 py-1'>
                        {index > 0 && (
                            <Button
                                variant='minimal'
                                size='icon-xs'
                                icon='chevron-left'
                                aria-label='Back'
                                onClick={closePanel}
                            />
                        )}
                        <h3 className='truncate px-1 type-column-header'>{title}</h3>
                    </div>
                )}

                <RenderPanel openPanel={openPanel} closePanel={closePanel} />
            </>
        )
    }

    const indices = controlled ? visible : [...panels.keys()]

    return (
        <div
            ref={viewport}
            className={cn(
                'relative overflow-clip transition-[height] duration-200 ease-out motion-reduce:transition-none',
                props.className,
            )}
        >
            {indices.map(index => (
                <div
                    key={index}
                    ref={index === active ? current : undefined}
                    inert={index !== active}
                    tabIndex={-1}
                    className={cn(
                        'flex max-h-[inherit] w-full flex-col outline-none transition-transform duration-200 ease-out',
                        'motion-reduce:transition-none',
                        fill ? 'h-full' : 'overflow-y-auto',
                        index !== active && 'absolute inset-x-0 top-0',
                        index < active && '-translate-x-full',
                        index > active && 'translate-x-full',
                        index === active && previous < active && 'starting:translate-x-full',
                        index === active && previous > active && 'starting:-translate-x-full',
                    )}
                    onTransitionEnd={index === previous ? handleTransitionEnd : undefined}
                >
                    {renderPanel(index)}
                </div>
            ))}
        </div>
    )
}
