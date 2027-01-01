import { useState, type ReactNode } from 'react'
import { AnimateDimensions } from '@quarry/standard-ui/foundations/animateDimensions'
import { Command } from '@quarry/standard-ui/foundations/command'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Footer } from './Footer'
import { Header } from './Header'
import { LinkFilters } from './LinkFilters'
import { LinkTypes } from './LinkTypes'
import { TargetTypes } from './TargetTypes'
import { LinkTypeSelectorLocalSDK } from './sdk'
import { LinkTypeSelectorContext } from './sdk/context'
import type { LinkTypeSelectorOptions } from './sdk/options'

export type { LinkTypeSelection } from './sdk/options'

interface Props extends LinkTypeSelectorOptions {
    title: string

    // Given when there's a panel to go back to.
    onBack?: () => void
}



/**
 * Picks the links to follow from some object types, and the object types they lead to. Only the panel: put it in a
 * popover, or push it on a stack. It's as wide as its longest link type, so what it's in shouldn't set a width.
 */
export function LinkTypeSelector({ title, onBack, ...options }: Props) {

    const [sdk] = useState(() => new LinkTypeSelectorLocalSDK(options))

    return (
        <LinkTypeSelectorContext value={sdk}>
            <div data-slot='link-type-selector' className='flex min-h-0 flex-col'>
                <div className='flex min-h-0'>
                    {/* On the left, where the popover grows. Outside the Command, which would take its keys. */}
                    <LinkFilters />

                    <Options>
                        <Header title={title} onBack={onBack} />
                        <Columns />
                    </Options>
                </div>

                <Footer />
            </div>
        </LinkTypeSelectorContext>
    )
}



// Apart from what's in it, so moving the highlight doesn't draw the lists again.
function Options({ children }: { children: ReactNode }) {

    const [highlighted, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [s.highlighted, sdk.actions])

    return (
        <Command.Root value={highlighted} onValueChange={actions.setHighlighted} className='flex min-w-0 flex-1 flex-col'>
            {children}
        </Command.Root>
    )
}



function Columns() {

    const [canPickTargets, listKey] = LinkTypeSelectorContext.useStore(s => [
        s.selectors.canPickTargets(s),

        // A new tab, search or direction starts again from the top of both lists.
        `${s.currentTab}:${s.searchText}:${s.direction}`,
    ])

    return (
        <Command.List label='Links and object types' aria-multiselectable>
            <div
                className={cn(
                    'grid divide-x',
                    canPickTargets && 'grid-cols-[minmax(0,max-content)_16rem]',
                    !canPickTargets && 'grid-cols-[minmax(0,max-content)]',
                )}
            >
                <AnimateDimensions width holdWhileBusy contentClassName='max-w-140 min-w-84'>
                    <LinkTypes key={listKey} />
                </AnimateDimensions>
                {canPickTargets && <TargetTypes key={listKey} />}
            </div>
        </Command.List>
    )
}
