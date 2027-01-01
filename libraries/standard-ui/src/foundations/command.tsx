import { Command as CommandPrimitive } from 'cmdk'
import type { ComponentProps } from 'react'

import { cn } from '../utils/cn'

// A search box over a list: the arrow keys, Enter and the mouse move the highlight and pick from it.
// It takes Enter from everything inside, so buttons belong outside. The caller does the searching.
function Root(props: ComponentProps<typeof CommandPrimitive>) {
    return <CommandPrimitive shouldFilter={false} vimBindings={false} {...props} />
}



// Its highlight runs from edge to edge, so the list around it has no padding.
function Item({ className, ...props }: ComponentProps<typeof CommandPrimitive.Item>) {
    return (
        <CommandPrimitive.Item
            className={cn(
                'flex h-8 cursor-pointer items-center gap-2 px-3 text-sm select-none',
                'data-[selected=true]:bg-highlight data-[selected=true]:text-highlight-foreground',
                className,
            )}
            {...props}
        />
    )
}



export const Command = {
    Root,
    List: CommandPrimitive.List,
    Item,
}
