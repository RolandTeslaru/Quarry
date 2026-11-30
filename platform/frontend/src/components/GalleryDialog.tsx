import type { ReactNode } from 'react'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { useSearch } from '@/hooks/useSearch'
import { ErrorNotice } from './ErrorNotice'

export namespace GalleryDialog {

    /** One kind of thing to make: a source type, a credential template. */
    export interface Item<Id extends string = string> {
        id:           Id
        title:        string
        description?: string
        /** 32px: a brand logo, or a fallback drawn smaller in the same square. */
        icon:         ReactNode
    }

    export interface Props<Id extends string> {
        dialog:            DialogSDK.TemplateProps
        title:             string
        description:       string
        /** "source type": the search's placeholder and its empty state. */
        noun:              string
        items:             Item<Id>[]
        /** The items' query: a spinner while it's pending, its error with a retry if it fails. */
        request:           { isPending: boolean, error: Error | null, refetch: () => unknown }
        onPick:            (id: Id) => void
    }
}

/**
 * Pick which kind of thing to make, from a searchable grid of cards (after
 * PretzelGraph's template gallery); the pick opens that kind's own dialog over it.
 *
 *   <GalleryDialog dialog={dialog} title='Connect a source' noun='source type' items={…} request={…} onPick={…} />
 */
export function GalleryDialog<Id extends string>({ dialog, title, description, noun, items, request, onPick }: GalleryDialog.Props<Id>) {
    const search = useSearch(items, item => `${item.title} ${item.description ?? ''}`)

    return (
        <DialogSDK.Template {...dialog} className='h-[min(600px,calc(100dvh-64px))] w-[min(960px,calc(100vw-32px))]'>
            {/* A bar: what it is on the left, the search on the right, a rule under both. */}
            <Dialog.Header className='flex-row items-center gap-4 border-b pb-3'>
                <Dialog.Title className='min-w-0 flex-1 truncate'>{title}</Dialog.Title>
                {/* For screen readers only, as in the Library selector: the bar is one line. */}
                <Dialog.Description className='sr-only'>{description}</Dialog.Description>
                <SearchInput
                    size='sm'
                    autoFocus
                    placeholder={`Search ${noun}s…`}
                    aria-label={`Search ${noun}s`}
                    wrapperClassName='w-64 shrink-0'
                    onSearch={search.setQuery}
                />
            </Dialog.Header>

            <Dialog.Body className='flex-1'>
                <GalleryContent
                    request={request}
                    items={search.results}
                    query={search.query}
                    noun={noun}
                    onPick={onPick}
                />
            </Dialog.Body>
        </DialogSDK.Template>
    )
}

interface ContentProps<Id extends string> extends Pick<GalleryDialog.Props<Id>, 'request' | 'items' | 'noun' | 'onPick'> {
    query: string
}

function GalleryContent<Id extends string>({ request, items, query, noun, onPick }: ContentProps<Id>) {
    if (request.isPending)
        return <Spinner className='mx-auto mt-16 size-6' role='status' aria-label={`Loading ${noun}s`} />

    if (request.error)
        return (
            <div className='flex flex-col items-start gap-3'>
                <ErrorNotice error={request.error} />
                <Button onClick={() => void request.refetch()}>Try again</Button>
            </div>
        )

    if (items.length === 0)
        return <NonIdealState icon='search' description={query ? `No ${noun} matches “${query}”.` : `No ${noun}s are available.`} />

    return (
        <div className='grid grid-cols-3 gap-2'>
            {items.map(item => (
                <GalleryCard key={item.id} item={item} onClick={() => onPick(item.id)} />
            ))}
        </div>
    )
}

function GalleryCard({ item, onClick }: { item: GalleryDialog.Item, onClick: () => void }) {
    return (
        <button
            type='button'
            onClick={onClick}
            className='flex cursor-pointer items-start gap-3 rounded-lg border bg-surface p-3 text-left hover:bg-muted'
        >
            <span className='grid size-8 shrink-0 place-items-center'>{item.icon}</span>
            <span className='flex min-w-0 flex-col gap-0.5 self-center'>
                <span className='type-label font-medium text-foreground'>{item.title}</span>
                {item.description && <span className='line-clamp-2 type-secondary'>{item.description}</span>}
            </span>
        </button>
    )
}
