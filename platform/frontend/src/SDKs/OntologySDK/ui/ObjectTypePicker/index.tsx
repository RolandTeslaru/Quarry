import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { selectTriggerClasses } from '@quarry/standard-ui/foundations/select'
import { Icon } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '../../sdk'
import { TypeIcon } from '../TypeIcon'
import { MetaList } from './list'
import { Preview } from './preview'

// How long typing rests before the list asks for what it matches.
const SEARCH_DELAY = 200

interface Props {
    value:        string
    onChange:     (rid: Ontology.ObjectType.Rid) => void
    placeholder?: string
}

/**
 * An object type to choose, as Foundry's picker: a search, the object types as meta (a page at a time, more as
 * the list scrolls), and the one under the cursor in full beside them. A form field's control.
 *
 * The keyboard stays in the search: up and down move through the list, Enter chooses.
 */
export function ObjectTypePicker({ value, onChange, placeholder = 'Select object type…' }: Props) {
    const [open, setOpen] = useState(false)
    const [text, setText] = useState('')
    const [search, setSearch] = useState('')
    const [activeIndex, setActiveIndex] = useState(0)

    const listRef = useRef<HTMLDivElement>(null)

    const [, [selectedRequest]] = OntologySDK.useWith(
        () => null,
        query => [{ ...query.objectType(value as Ontology.ObjectType.Rid), enabled: value !== '' }],
    )

    const metasRequest = useInfiniteQuery({ ...OntologySDK.query.objectTypeMetas(search), enabled: open })

    const metas: Ontology.ObjectType.Meta[] = []

    for (const page of metasRequest.data?.pages ?? [])
        metas.push(...page.objectTypes)

    const active = metas[activeIndex] ?? null

    useEffect(() => {
        const timer = setTimeout(() => setSearch(text.trim()), SEARCH_DELAY)

        return () => clearTimeout(timer)
    }, [text])

    // Another search: its list starts at the top.
    useEffect(() => setActiveIndex(0), [search])



    function openChange(next: boolean) {
        setOpen(next)

        if (!next)
            setText('')
    }



    function choose(meta: Ontology.ObjectType.Meta) {
        onChange(meta.rid)
        openChange(false)
    }



    function moveActive(next: number) {
        const index = Math.max(0, Math.min(next, metas.length - 1))

        setActiveIndex(index)
        listRef.current?.querySelector(`[data-index='${index}']`)?.scrollIntoView({ block: 'nearest' })
    }



    function keyDown(event: KeyboardEvent<HTMLInputElement>) {
        switch (event.key) {
            case 'ArrowDown':
                event.preventDefault()
                moveActive(activeIndex + 1)
                break

            case 'ArrowUp':
                event.preventDefault()
                moveActive(activeIndex - 1)
                break

            case 'Enter':
                event.preventDefault()

                if (active)
                    choose(active)

                break
        }
    }

    return (
        <Popover.Root open={open} onOpenChange={openChange}>
            <Form.Control>
                <Popover.Trigger type='button' data-size='default' className={selectTriggerClasses()}>
                    <SelectedValue objectType={selectedRequest.data} placeholder={placeholder} />
                    <Icon name='chevron-down' className='size-4 opacity-50' />
                </Popover.Trigger>
            </Form.Control>

            <Popover.Content align='start' className='flex h-96 w-xl flex-col p-0'>
                <label className='flex h-10 shrink-0 items-center gap-2 border-b px-3'>
                    <Icon name='search' size={14} className='shrink-0 text-muted-foreground' />
                    <input
                        autoFocus
                        value={text}
                        placeholder='Search object types…'
                        onChange={event => setText(event.target.value)}
                        onKeyDown={keyDown}
                        className='min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground'
                    />
                </label>

                {/* Clipped here, not on the popover: its pointer sits outside it. */}
                <div className='grid min-h-0 flex-1 grid-cols-2 overflow-hidden rounded-b-lg'>
                    <MetaList
                        ref={listRef}
                        request={metasRequest}
                        metas={metas}
                        activeIndex={activeIndex}
                        selectedRid={value}
                        onActive={setActiveIndex}
                        onChoose={choose}
                    />

                    <Preview rid={active?.rid ?? null} />
                </div>
            </Popover.Content>
        </Popover.Root>
    )
}

interface SelectedValueProps {
    objectType:  Ontology.ObjectType | undefined
    placeholder: string
}

/** The chosen object type by its icon and name, or what to do while there's none. */
function SelectedValue({ objectType, placeholder }: SelectedValueProps) {
    if (!objectType)
        return <span className='truncate text-muted-foreground'>{placeholder}</span>

    return (
        <span className='flex min-w-0 items-center gap-2'>
            <TypeIcon ui={objectType.ui} size={18} />
            <span className='truncate'>{objectType.name}</span>
        </span>
    )
}
