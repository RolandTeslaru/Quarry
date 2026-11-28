import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ago, dateTime } from '@/utils/format'
import type { LinkTypePage, ObjectTypePage } from '../constants'

interface Props {
    /** The home tab it goes back to, and what it's called. */
    back:      { label: string; view?: 'link-types' | 'action-types' }
    /** What the page is about, under the back link. */
    header:    ReactNode
    updatedAt: Date
    /** Its pages: TypeSidebarPage links. */
    children:  ReactNode
}

/** A type's sidebar, as Foundry's Ontology Manager has it: back to the list, the type, its pages, when it last changed. */
export function TypeSidebar({ back, header, updatedAt, children }: Props) {
    return (
        <div className='flex min-h-full flex-col'>
            <div className='px-2 pt-2 pb-1'>
                <Button asChild variant='minimal' icon='arrow-left' className='w-full justify-start px-2 [--button-fg:var(--muted-foreground)]'>
                    <Link to='/ontology-studio' search={back.view ? { view: back.view } : {}}>
                        {back.label}
                    </Link>
                </Button>
            </div>

            <div className='px-3 pb-3'>{header}</div>

            <nav aria-label='Pages' className='flex flex-col gap-0.5 border-t p-2'>
                {children}
            </nav>

            <p className='mt-auto border-t px-3 py-2.5 type-secondary' title={dateTime(updatedAt)}>
                Last edited {ago(updatedAt)}
            </p>
        </div>
    )
}

interface PageProps {
    icon:    IconName
    label:   string
    active:  boolean
    /** Its `?page=`; none for the overview. */
    page?:   Exclude<ObjectTypePage | LinkTypePage, 'overview'>
    count?:  number
}

/** One of a type's pages: the current one tinted, as Foundry marks it. */
export function TypeSidebarPage({ icon, label, active, page, count }: PageProps) {
    return (
        <Link
            to='.'
            search={page ? { page } : {}}
            aria-current={active ? 'page' : undefined}
            className={cn(
                'flex h-8 items-center gap-2 rounded-sm px-2 type-label hover:bg-muted',
                active && 'bg-primary/10 font-medium text-primary hover:bg-primary/10',
            )}
        >
            <Icon name={icon} size={14} className={active ? 'text-primary' : 'text-muted-foreground'} />
            <span className='flex-1'>{label}</span>
            {count !== undefined && <span className='type-secondary'>{count}</span>}
        </Link>
    )
}
