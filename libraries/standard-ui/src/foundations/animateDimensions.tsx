import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { cn } from '../utils/cn'

interface Props {
    // Which of them follow the content. The other is left to CSS.
    width?:  boolean
    height?: boolean

    // Gets no smaller while something inside is busy loading, so it doesn't shrink and grow back.
    holdWhileBusy?: boolean

    // Where there's less room than the content needs, the content gets narrower too (and can shorten its text),
    // instead of being cut off at the end. Only with `width`.
    shrinkToFit?: boolean

    className?:        string
    contentClassName?: string        // the limits go here: a smallest or largest size
    children:          ReactNode
}



/**
 * As big as its content, sliding to the new size when that changes. CSS can only slide between lengths, so the
 * content is measured, and the frame around it gets the size in pixels. With two known sizes, a transition will do.
 *
 *   <AnimateDimensions width contentClassName='min-w-80 max-w-140'>…</AnimateDimensions>
 */
export function AnimateDimensions({
    width = false,
    height = false,
    holdWhileBusy = false,
    shrinkToFit = false,
    className,
    contentClassName,
    children,
}: Props) {

    const frameRef   = useRef<HTMLDivElement>(null)
    const contentRef = useRef<HTMLDivElement>(null)

    function resize() {

        const frame   = frameRef.current
        const content = contentRef.current

        if (!frame || !content)
            return

        // What it needs, not what it was shrunk to.
        if (shrinkToFit)
            content.style.maxWidth = 'none'

        const settledWidth  = `${content.offsetWidth}px`
        const settledHeight = `${content.offsetHeight}px`

        if (shrinkToFit)
            content.style.maxWidth = ''

        if (width)
            frame.style.width = settledWidth

        if (height)
            frame.style.height = settledHeight

        frame.style.setProperty('--settled-width', settledWidth)
        frame.style.setProperty('--settled-height', settledHeight)
    }

    useLayoutEffect(() => {

        const content = contentRef.current

        if (!content)
            return

        resize()

        const observer = new ResizeObserver(resize)
        observer.observe(content)

        return () => observer.disconnect()
    }, [width, height, shrinkToFit])

    // Content held to the frame's width doesn't change size when it needs more, so the observer wouldn't notice.
    useLayoutEffect(() => {
        if (shrinkToFit)
            resize()
    })

    return (
        <div
            ref={frameRef}
            className={cn(
                'box-content overflow-clip transition-[width,height] duration-200 ease-out motion-reduce:transition-none',
                width && 'max-w-full',
                className,
            )}
        >
            {/* Held here, on what's measured. Held further in, a scrollbar would add to the size each time. */}
            <div
                ref={contentRef}
                className={cn(
                    width && 'w-max',
                    shrinkToFit && 'max-w-full',
                    holdWhileBusy && width && 'has-aria-busy:min-w-(--settled-width)',
                    holdWhileBusy && height && 'has-aria-busy:min-h-(--settled-height)',
                    contentClassName,
                )}
            >
                {children}
            </div>
        </div>
    )
}
