import type { ReactNode } from 'react'
import { NodeViewWrapper } from '@tiptap/react'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { cn } from '@quarry/standard-ui/utils/cn'

interface Props {
    icon:     ReactNode
    name:     string
    // Its background, a Tailwind class in the accent of what it mentions.
    tile:     string
    selected: boolean
    // What its popover shows.
    children: ReactNode
}

interface MissingProps {
    selected: boolean
    loading:  boolean
    failed:   boolean
}

// Inline text rather than a box: a box lets the punctuation after it wrap onto the next line.
const chip = 'rounded box-decoration-clone px-1 py-0.5'
const ring = 'ring-2 ring-primary/50'



export function Mention({ icon, name, tile, selected, children }: Props) {

    const [firstWord] = name.split(' ')

    return (
        <Popover.Root>
            <Popover.Trigger asChild>
                <NodeViewWrapper
                    as='span'
                    role='button'
                    className={cn(chip, 'cursor-pointer hover:brightness-95 dark:hover:brightness-125', tile, selected && ring)}
                >
                    {/* The icon never ends a line on its own. */}
                    <span className='whitespace-nowrap'>
                        <span className='mr-1 -mt-[0.15em] inline-flex align-middle'>{icon}</span>
                        {firstWord}
                    </span>
                    {name.slice(firstWord.length)}
                </NodeViewWrapper>
            </Popover.Trigger>

            {/* The mention stays selected in the editor, so Backspace still deletes it. */}
            <Popover.Content
                align='start'
                sideOffset={4}
                className='w-80 p-3'
                onOpenAutoFocus={event => event.preventDefault()}
                onCloseAutoFocus={event => event.preventDefault()}
            >
                {children}
            </Popover.Content>
        </Popover.Root>
    )
}



export function MissingMention({ selected, loading, failed }: MissingProps) {

    if (loading) {
        return (
            <NodeViewWrapper
                as='span'
                role='status'
                aria-label='Loading mention'
                className='inline-block h-5 w-28 animate-pulse rounded bg-secondary align-bottom'
            />
        )
    }

    return (
        <NodeViewWrapper
            as='span'
            title={failed ? undefined : 'It was deleted, or you don’t have access to it'}
            className={cn(chip, 'bg-muted text-muted-foreground', selected && ring)}
        >
            {failed ? 'Couldn’t load' : 'Unavailable'}
        </NodeViewWrapper>
    )
}
