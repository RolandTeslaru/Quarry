'use client'

import * as React from 'react'
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible'
import { cn } from '../utils/cn'

function Root({ ...props }: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
    return <CollapsiblePrimitive.Root data-slot='collapsible' {...props} />
}

function Trigger({ ...props }: React.ComponentProps<typeof CollapsiblePrimitive.Trigger>) {
    return <CollapsiblePrimitive.Trigger data-slot='collapsible-trigger' {...props} />
}

// Its height slides open and shut; it stays mounted until it's shut.
function Content({ className, ...props }: React.ComponentProps<typeof CollapsiblePrimitive.Content>) {
    return (
        <CollapsiblePrimitive.Content
            data-slot='collapsible-content'
            className={cn('overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down', className)}
            {...props}
        />
    )
}

export const Collapsible = { Root, Trigger, Content }
