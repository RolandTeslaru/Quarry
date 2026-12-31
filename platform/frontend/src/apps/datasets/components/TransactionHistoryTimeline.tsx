import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Catalog, Dataset } from '@quarry/shared/domain'
import { Pagination } from '@/components/Pagination'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { ago, dateTime, fileSize, number } from '@/utils/format'

type Entry = Dataset.API.GetHistory.Entry

interface Props {
    rid:      Dataset.Rid
    selected: Dataset.Sequence | undefined              // undefined: the latest
    onSelect: (sequence: Dataset.Sequence | undefined) => void
}

const TYPE_LABELS: Record<Catalog.Transaction.Type, string> = {
    snapshot: 'Snapshot',
    append:   'Append',
    update:   'Update',
    delete:   'Delete',
}

/** Rows the skeleton draws. */
const SKELETON_ROWS = [0, 1, 2, 3, 4, 5]


/**
 * The dataset's transactions, newest first, on one rail: open ones on top (nothing to read yet), then each version.
 * The rail breaks under a snapshot, since the versions above it don't hold what came before. Picking a version shows it
 * in the preview; the newest one is "latest", which follows new commits.
 */
export function TransactionHistoryTimeline({ rid, selected, onSelect }: Props) {

    const request = Pagination.useScroll(offset => DatasetsSDK.query.dataset.getHistory(rid, { offset }))

    return (
        <Pagination.QueryResult request={request} skeleton={<HistorySkeleton />}>
            {({ pages }) => (
                <HistoryList
                    pages={pages}
                    hasOlder={request.hasNextPage}
                    selected={selected}
                    onSelect={onSelect}
                />
            )}
        </Pagination.QueryResult>
    )
}



interface HistoryListProps extends Omit<Props, 'rid'> {
    pages:    Dataset.API.GetHistory.Response[]
    hasOlder: boolean
}



function HistoryList({ pages, hasOlder, selected, onSelect }: HistoryListProps) {

    const entries = pages.flatMap(page => page.transactions)
    const views   = getActingViews(pages.flatMap(page => page.views))

    if (!entries.length)
        return <NonIdealState icon='history' iconSize={28} description='No transactions yet' />

    const latest = getLatestSequence(entries)
    const shown  = selected ?? latest

    function select(sequence: Dataset.Sequence) {
        if (sequence === latest)
            onSelect(undefined)
        else
            onSelect(sequence)
    }

    return (
        <ol aria-label='Transactions' className='flex flex-col py-1'>
            {entries.map((entry, index) => {
                const { rid, sequence } = entry.transaction

                return (
                    <HistoryRow
                        key={rid}
                        entry={entry}
                        views={views}
                        lineAbove={index > 0 && entries[index - 1].transaction.type !== 'snapshot'}
                        lineBelow={index < entries.length - 1 || hasOlder}
                        selected={sequence !== null && sequence === shown}
                        onSelect={select}
                    />
                )
            })}
        </ol>
    )
}



interface HistoryRowProps {
    entry:     Entry
    views:     Record<number, Dataset.View>
    lineAbove: boolean
    lineBelow: boolean
    selected:  boolean
    onSelect:  (sequence: Dataset.Sequence) => void
}

function HistoryRow({ entry, views, lineAbove, lineBelow, selected, onSelect }: HistoryRowProps) {
    const { transaction } = entry

    const sequence = transaction.sequence
    const snapshot = transaction.type === 'snapshot'
    const at       = transaction.finishedAt ?? transaction.startedAt

    let view: Dataset.View | undefined

    if (sequence !== null)
        view = views[sequence]

    return (
        <li>
            <button
                type='button'
                disabled={sequence === null}
                aria-current={selected || undefined}
                onClick={() => sequence !== null && onSelect(sequence)}
                className={cn(
                    'flex w-full gap-3 px-3 text-left',
                    'enabled:cursor-pointer enabled:hover:bg-muted',
                    selected && 'bg-accent enabled:hover:bg-accent',
                )}
            >
                <Rail
                    above={lineAbove}
                    below={lineBelow && !snapshot}
                    open={sequence === null}
                    snapshot={snapshot}
                    selected={selected}
                />

                <span className='flex min-w-0 flex-1 flex-col py-2'>
                    <span className='flex items-baseline gap-2'>
                        <span className={cn('type-body', sequence === null && 'text-muted-foreground')}>
                            {sequence === null ? 'Open' : `Version ${number(sequence)}`}
                        </span>
                        <span className='type-secondary'>{TYPE_LABELS[transaction.type]}</span>
                        <time dateTime={at.toISOString()} title={dateTime(at)} className='ml-auto shrink-0 type-secondary'>
                            {ago(at)}
                        </time>
                    </span>

                    <span className='truncate type-secondary'>{getOrigin(transaction)} · {getAdded(entry)}</span>

                    {view && (
                        <span className='flex items-center gap-1 type-secondary'>
                            <Icon name='th-derived' size={12} className='shrink-0' />
                            {getViewLabel(view)}
                        </span>
                    )}
                </span>
            </button>
        </li>
    )
}


interface RailProps {
    above:    boolean
    below:    boolean
    open:     boolean
    snapshot: boolean
    selected: boolean
}

// The line through each row's dot, broken between a snapshot and the versions before it.
function Rail({ above, below, open, snapshot, selected }: RailProps) {
    return (
        <span aria-hidden className='relative w-3 shrink-0'>
            {above && <span className='absolute top-0 left-1/2 h-[18px] w-px -translate-x-1/2 bg-separator' />}
            {below && <span className='absolute top-[18px] bottom-0 left-1/2 w-px -translate-x-1/2 bg-separator' />}

            <span
                className={cn(
                    'absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full',
                    snapshot ? 'top-[18px] size-2.5' : 'top-[18px] size-2',
                    open && 'border border-muted-foreground bg-surface',
                    !open && (selected ? 'bg-primary' : 'bg-muted-foreground'),
                )}
            />
        </span>
    )
}


function HistorySkeleton() {
    return (
        <div className='flex flex-col gap-4 px-3 py-3' role='status' aria-label='Loading history'>
            {SKELETON_ROWS.map(row => (
                <div key={row} className='flex flex-col gap-1.5'>
                    <Skeleton className='h-4 w-32' />
                    <Skeleton className='h-3 w-48' />
                </div>
            ))}
        </div>
    )
}



// The newest committed version. Open transactions come before it.
function getLatestSequence(entries: Entry[]): Dataset.Sequence | null {

    for (const { transaction } of entries)
        if (transaction.status === 'committed')
            return transaction.sequence

    return null
}



// The view acting at each version: the newest of those holding from it (views come newest first).
function getActingViews(views: Dataset.View[]): Record<number, Dataset.View> {
    const acting: Record<number, Dataset.View> = {}

    for (const view of views)
        acting[view.sequence] ??= view

    return acting
}



function getOrigin(transaction: Catalog.Transaction): string {
    const { provenance } = transaction

    switch (provenance.type) {
        case 'forge-job':
            return 'Built'

        case 'user-upload':
            if (provenance.filename)
                return `Uploaded ${provenance.filename}`

            return 'Uploaded files'

        case 'user-schema-edit':
            return 'Schema edit'

        case 'user-api':
            return 'Written through the API'
    }
}



function getAdded({ transaction, addedFiles, addedBytes }: Entry): string {
    if (addedFiles === 0)
        return transaction.type === 'delete' ? 'Removes files' : 'No files added'

    const files = addedFiles === 1 ? '1 file' : `${number(addedFiles)} files`

    return `${files} · ${fileSize(addedBytes)}`
}



function getViewLabel(view: Dataset.View): string {
    if (!view.schema)
        return 'Schema removed: raw files'

    if (view.origin === 'detected')
        return 'Schema detected'

    return 'Schema applied'
}
