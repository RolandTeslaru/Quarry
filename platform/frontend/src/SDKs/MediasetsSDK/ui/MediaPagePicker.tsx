import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Mediaset } from '@quarry/shared/domain'
import { Input } from '@quarry/standard-ui/foundations/input'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ErrorNotice } from '@/components/ErrorNotice'
import { fileSize, number } from '@/utils/format'
import { MediasetsSDK } from '../sdk'
import { MediaThumbnail } from './MediaThumbnail'

type Page = Mediaset.Item.Page

interface Props {
    item:         Mediaset.Item
    // Null: the whole file.
    page:         Page | null
    onPageChange: (page: Page | null) => void
}



// The chosen file, and for a PDF, which of its pages.
export function MediaPagePicker({ item, page, onPageChange }: Props) {

    const paged = item.metadata.mimeType === 'application/pdf'

    return (
        <>
            <div className='flex flex-col gap-0.5 border-b p-3'>
                <h3 className='type-label wrap-anywhere'>{item.logicalPath}</h3>
                <p className='type-secondary'>{item.format.toUpperCase()} · {fileSize(item.bytes)}</p>
            </div>

            {paged ? (
                <Pages item={item} page={page} onPageChange={onPageChange} />
            ) : (
                <MediaThumbnail item={item} size={512} className='flex-1 p-4' />
            )}
        </>
    )
}



function Pages({ item, page, onPageChange }: Props) {

    const list = useRef<HTMLDivElement>(null)

    // What's typed, until it's left: half a number isn't a page yet.
    const [draft, setDraft] = useState<string | null>(null)

    const [, [request]] = MediasetsSDK.useWith(
        () => null,
        query => [query.item.getPageCount(item.rid)],
    )

    const count = request.data?.count ?? null

    useEffect(() => {
        list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    }, [page])

    // A file that can't be opened has no page to choose.
    useEffect(() => {
        if (request.data?.count === null)
            onPageChange(null)
    }, [request.data])

    if (request.isPending)
        return <Skeleton className='m-3 h-60' aria-label='Loading pages' />

    if (request.isError)
        return <div className='px-3'><ErrorNotice error={request.error} /></div>

    if (count === null)
        return <p className='type-secondary p-3'>Its pages can’t be shown, so the whole document is selected.</p>

    const pages = Array.from({ length: count }, (_, index) => index + 1)

    function typePage(value: string) {

        setDraft(value)

        if (pages.includes(Number(value)))
            onPageChange(Number(value))
    }

    function choose(choice: Page | null) {
        setDraft(null)
        onPageChange(choice)
    }

    return (
        <>
            <label className='flex items-center gap-2 border-b px-3 py-2 type-body'>
                Page
                <Input
                    type='number'
                    size='sm'
                    min={1}
                    max={count}
                    value={draft ?? page ?? ''}
                    className='w-16 tabular-nums'
                    onChange={event => typePage(event.target.value)}
                    onBlur={() => setDraft(null)}
                />
                <span className='type-secondary'>of {number(count)}</span>
            </label>

            <ScrollArea.Root className='min-h-0 flex-1'>
                <div ref={list} className='grid grid-cols-2 gap-2 p-3'>
                    <Choice selected={page === null} onSelect={() => choose(null)}>
                        <span className='flex aspect-[4/5] w-full items-center justify-center type-secondary'>
                            {number(count)} {count === 1 ? 'page' : 'pages'}
                        </span>
                        Whole document
                    </Choice>

                    {pages.map(choice => (
                        <Choice key={choice} selected={page === choice} onSelect={() => choose(choice)}>
                            <MediaThumbnail item={item} size={512} page={choice} className='aspect-[4/5] w-full' />
                            {number(choice)}
                        </Choice>
                    ))}
                </div>
            </ScrollArea.Root>
        </>
    )
}

interface ChoiceProps {
    selected: boolean
    onSelect: () => void
    children: ReactNode
}



function Choice({ selected, onSelect, children }: ChoiceProps) {
    return (
        <button
            type='button'
            aria-pressed={selected}
            className='flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-md p-2 type-secondary outline-none
                hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring
                aria-pressed:bg-highlight aria-pressed:ring-1 aria-pressed:ring-primary'
            onClick={onSelect}
        >
            {children}
        </button>
    )
}
