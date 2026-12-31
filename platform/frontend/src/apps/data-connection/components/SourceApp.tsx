import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Accordion } from '@quarry/standard-ui/foundations/accordion'
import { Button } from '@quarry/standard-ui/foundations/button'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import type { DataConnection, Library } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { DataConnectionSDK } from '@/SDKs/DataConnectionSDK/sdk'
import type { FilesPreset } from '@/SDKs/DataConnectionSDK/dialogs/sync-dialogs'
import { escapeGlob, getFileName, getFolderName } from '@/SDKs/DataConnectionSDK/ui/files'
import { SourceFolderList } from '@/SDKs/DataConnectionSDK/ui/SourceFolderList'
import { SourceFolderTree } from '@/SDKs/DataConnectionSDK/ui/SourceFolderTree'
import { SourceTableTree } from '@/SDKs/DataConnectionSDK/ui/SourceTableTree'
import { SourceTablePreview } from '@/SDKs/DataConnectionSDK/ui/SourceTablePreview'
import { SyncPanel } from '@/SDKs/DataConnectionSDK/ui/SyncPanel'
import { UserLink } from '@/SDKs/IdentitySDK/ui/UserLink'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { Copyable } from '@/components/Copyable'
import { Detail, Details } from '@/components/Details'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceLocation } from '@/components/ResourceLocation'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { ResourceIcon } from '@/components/ResourceIcon'
import { useTask } from '@/hooks/useTask'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ago, dateTime } from '@/utils/format'
import { dataConnectionApp } from '../definition'

interface Props {
    rid:   DataConnection.Source.Rid
    /** The table open in the content (the route's search); none shows the syncs. */
    table: DataConnection.Source.Table | null
    /** For a source holding files (S3): the folder open in the content, as its prefix ("" the root). */
    folder: string | null
}

/** What a new sync starts from: a table, or files, picked in Explore. */
interface SyncPreset {
    table?: DataConnection.Source.Table
    files?: FilesPreset
}

/**
 * The Data Connection app on one source, laid out like the dataset viewer: the
 * source's details and its tables (or folders) in the left sidebar; the content
 * shows the table picked there, live, in the same table viewer as a dataset, or
 * the folder's files — or, with none picked, the source's syncs and runs.
 */
export function SourceApp({ rid, table, folder }: Props) {
    const [[source, definition], [sourceRequest, definitionsRequest]] = DataConnectionSDK.useWith(
        state => getSourceWithDefinition(state, rid),
        query => [query.source.get(rid), query.source.listDefinitions],
    )

    const [task, withTask] = useTask()

    const testConnection = withTask(async () => {
        const result = await DataConnectionSDK.actions.source.test(rid)

        if (result.ok)
            NotificationSDK.toast.success('Connection successful', { description: 'The source can be reached with the configured credential.' })
        else
            NotificationSDK.toast.error('Connection failed', { description: result.error })
    })

    function createSync(preset: SyncPreset = {}) {
        if (source && definition)
            DataConnectionSDK.dialogs.sync.openCreate({ source, definition, ...preset })
    }

    const explore = definition?.capabilities.explore ?? null

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={dataConnectionApp.glyph} />
                    <App.Nav.Rows>
                        <ResourceBreadcrumbs rid={rid} />
                    </App.Nav.Rows>
                </App.Nav.Start>

                <App.Nav.End>
                    <Button icon='link' loading={task.pending} disabled={!source} onClick={testConnection}>
                        Test connection
                    </Button>
                    <Button intent='primary' icon='plus' disabled={!definition} onClick={() => createSync()}>
                        Create sync
                    </Button>
                </App.Nav.End>
            </App.Nav>

            <App.LeftSidebar className='w-96'>
                <Tabs.Root defaultValue={table || folder !== null ? 'explore' : 'about'} className='gap-0'>
                    <Tabs.List variant='underline' className='w-full justify-start border-b border-border px-3' aria-label='Source details'>
                        <Tabs.Trigger value='about'>About</Tabs.Trigger>
                        {explore && <Tabs.Trigger value='explore'>Explore</Tabs.Trigger>}
                    </Tabs.List>

                    <div className='flex items-start gap-2 px-3 py-2.5'>
                        <App.Glyph glyph={dataConnectionApp.glyph} size={16} bare className='mt-0.5' />
                        <h2 className='text-sm font-semibold break-all'>{source?.name ?? ''}</h2>
                    </div>

                    <Tabs.Content value='about'>
                        {source && <AboutPanel source={source} definition={definition} />}
                    </Tabs.Content>

                    {explore && (
                        <Tabs.Content value='explore'>
                            {explore === 'tables'
                                ? <ExplorePanel rid={rid} selected={table} />
                                : <FolderPanel rid={rid} selected={folder} />}
                        </Tabs.Content>
                    )}
                </Tabs.Root>
            </App.LeftSidebar>

            <App.Content>
                {table && (
                    <TableContent rid={rid} table={table} onCreateSync={() => createSync({ table })} canCreateSync={!!definition} />
                )}

                {folder !== null && (
                    <FolderContent
                        rid={rid}
                        prefix={folder}
                        sourceName={source?.name ?? ''}
                        canCreateSync={!!definition}
                        onCreateSync={files => createSync({ files })}
                    />
                )}

                {!table && folder === null && (
                    <>
                        <App.Content.Toolbar>
                            <span className='text-sm font-medium'>Syncs &amp; runs</span>
                            <span className='text-xs text-muted-foreground'>Copy from the source into versioned datasets.</span>
                        </App.Content.Toolbar>

                        <div className='p-6'>
                            <ErrorNotice error={sourceRequest.error ?? definitionsRequest.error} />

                            {(sourceRequest.isPending || definitionsRequest.isPending) && (
                                <Spinner className='size-6' role='status' aria-label='Loading' />
                            )}

                            {source && <SyncPanel source={source} />}
                        </div>
                    </>
                )}
            </App.Content>
        </App.Overlay>
    )
}

interface TableContentProps {
    rid:           DataConnection.Source.Rid
    table:         DataConnection.Source.Table
    canCreateSync: boolean
    onCreateSync:  () => void
}

/** The picked table: its live first rows, with a way to sync it or close it (back to the syncs). */
function TableContent({ rid, table, canCreateSync, onCreateSync }: TableContentProps) {
    const navigate = useNavigate()

    const [, [previewRequest]] = DataConnectionSDK.useWith(
        () => null,
        query => [query.source.previewTable(rid, table)],
    )

    const preview = previewRequest.data

    return (
        <>
            <App.Content.Toolbar>
                <span className='truncate font-mono text-sm font-medium'>{table.schema}.{table.name}</span>
                <span className='shrink-0 text-xs text-muted-foreground'>Live from source</span>

                <div className='ml-auto flex shrink-0 items-center gap-2'>
                    {preview && (
                        <span className='text-xs text-muted-foreground'>
                            Showing {preview.rows.length} rows · {preview.columns.length} columns
                        </span>
                    )}
                    <Button
                        variant='minimal'
                        size='sm'
                        icon='refresh'
                        aria-label='Refresh'
                        loading={previewRequest.isFetching}
                        onClick={() => void previewRequest.refetch()}
                    />
                    <Button size='sm' icon='plus' disabled={!canCreateSync} onClick={onCreateSync}>
                        Create sync
                    </Button>
                    <Button
                        variant='minimal'
                        size='sm'
                        icon='cross'
                        aria-label='Close table'
                        onClick={() => void navigate({ to: '/data-connection/sources/$rid', params: { rid }, search: {} })}
                    />
                </div>
            </App.Content.Toolbar>

            <div className='min-h-0 flex-1'>
                <SourceTablePreview rid={rid} table={table} />
            </div>
        </>
    )
}

interface FolderContentProps {
    rid:           DataConnection.Source.Rid
    prefix:        string
    /** What a sync of the root is called by default. */
    sourceName:    string
    canCreateSync: boolean
    onCreateSync:  (files: FilesPreset) => void
}

/**
 * The picked folder, live: its subfolders and files, and, as Foundry's Explore, a sync of the whole folder, of the
 * files a filter matches, or of one file. Each opens the sync wizard prefilled; its dataset is named after what it
 * copies, with `_raw`.
 */
function FolderContent({ rid, prefix, sourceName, canCreateSync, onCreateSync }: FolderContentProps) {
    const navigate = useNavigate()

    const [pattern, setPattern] = useState('')

    const [, [folderRequest]] = DataConnectionSDK.useWith(
        () => null,
        query => [query.source.browse(rid, prefix)],
    )

    const folder = folderRequest.data

    function open(next: string) {
        void navigate({ to: '/data-connection/sources/$rid', params: { rid }, search: { folder: next || '/' } })
    }

    function addFolder() {
        const name = prefix === '' ? sourceName : getFolderName(prefix)

        onCreateSync({ prefix, pattern: pattern || undefined, name: `${name}_raw` })
    }

    // "orders-2026-10.csv" → orders-2026-10_raw, copying that file only.
    function addFile(file: DataConnection.Source.File) {
        const name = getFileName(file.key)
        const stem = name.replace(/\.[^.]*$/, '')

        onCreateSync({ prefix, pattern: escapeGlob(name), name: `${stem}_raw` })
    }

    return (
        <>
            <App.Content.Toolbar>
                <span className='truncate font-mono text-sm font-medium'>{prefix || '/'}</span>
                <span className='shrink-0 text-xs text-muted-foreground'>Live from source</span>

                <div className='ml-auto flex shrink-0 items-center gap-2'>
                    <SearchInput wrapperClassName='w-56' size='sm' placeholder='Filter files, like *.csv' onSearch={setPattern} />
                    <Button
                        variant='minimal'
                        size='sm'
                        icon='refresh'
                        aria-label='Refresh'
                        loading={folderRequest.isFetching}
                        onClick={() => void folderRequest.refetch()}
                    />
                    <Button size='sm' icon='plus' disabled={!canCreateSync} onClick={addFolder}>
                        Add sync
                    </Button>
                    <Button
                        variant='minimal'
                        size='sm'
                        icon='cross'
                        aria-label='Close folder'
                        onClick={() => void navigate({ to: '/data-connection/sources/$rid', params: { rid }, search: {} })}
                    />
                </div>
            </App.Content.Toolbar>

            <div className='min-h-0 flex-1 overflow-y-auto'>
                <ErrorNotice error={folderRequest.error} />

                {folderRequest.isPending && <Spinner className='m-4 size-6' role='status' aria-label='Loading files' />}

                {folder && <SourceFolderList folder={folder} pattern={pattern} onOpen={open} onAddFile={addFile} />}
            </div>
        </>
    )
}

interface AboutPanelProps {
    source:     DataConnection.Source
    definition: DataConnection.Source.Definition | undefined
}

function AboutPanel({ source, definition }: AboutPanelProps) {
    return (
        <div className='flex flex-col'>
            <p className='px-3 py-3 text-sm text-muted-foreground'>{source.description || 'No description.'}</p>

            <Accordion.Root type='multiple' defaultValue={['details']} className='border-t border-border'>
                <Accordion.Item value='details'>
                    <Accordion.Trigger className='px-3'>Details</Accordion.Trigger>
                    <Accordion.Content className='px-3 pb-3'>
                        <Details>
                            <Detail label='Source type'>{definition?.displayName ?? source.definitionId}</Detail>
                            <Detail label='Credential'>
                                {source.credentialRid ? <ResourceName rid={source.credentialRid} /> : 'None required'}
                            </Detail>
                            <Detail label='Syncs into'>
                                {source.outputFolderRid ? <ResourceName rid={source.outputFolderRid} /> : 'Its own folder'}
                            </Detail>
                            <Detail label='Updated'>
                                <span title={dateTime(source.updatedAt)}>{ago(source.updatedAt)}</span>
                            </Detail>
                            <Detail label='Created'>
                                <span title={dateTime(source.createdAt)}>
                                    {ago(source.createdAt)} by {source.createdBy ? <UserLink rid={source.createdBy} /> : 'the system'}
                                </span>
                            </Detail>
                            <Detail label='Location'><ResourceLocation rid={source.rid} /></Detail>
                            <Detail label='RID'><Copyable value={source.rid} what='RID' /></Detail>
                        </Details>
                    </Accordion.Content>
                </Accordion.Item>
            </Accordion.Root>
        </div>
    )
}

/** A resource by name with its icon, opening it (its path loads it). */
function ResourceName({ rid }: { rid: Library.Resource.Rid }) {
    const [resource] = LibrarySDK.useWith(
        state => state.resources[rid],
        query => [query.resource.getPath(rid)],
    )

    if (!resource)
        return <span className='text-muted-foreground'>…</span>

    return (
        <Link {...resourceRoute(resource.type, resource.rid)} className='flex min-w-0 items-center gap-1.5 hover:underline'>
            <ResourceIcon type={resource.type} size='xs' />
            <span className='truncate' title={resource.name}>{resource.name}</span>
        </Link>
    )
}

interface ExplorePanelProps {
    rid:      DataConnection.Source.Rid
    selected: DataConnection.Source.Table | null
}

/** The source's tables by schema, searchable; picking one opens it in the content. */
function ExplorePanel({ rid, selected }: ExplorePanelProps) {
    const navigate = useNavigate()

    const [tables, [tablesRequest]] = DataConnectionSDK.useWith(
        state => state.tables[rid] ?? [],
        query => [query.source.explore(rid)],
    )

    const [query, setQuery] = useState('')

    function open(table: DataConnection.Source.Table) {
        void navigate({ to: '/data-connection/sources/$rid', params: { rid }, search: { schema: table.schema, table: table.name } })
    }

    return (
        <div className='flex flex-col gap-2 py-3'>
            <div className='flex items-center gap-1.5'>
                <SearchInput wrapperClassName='flex-1' size='sm' placeholder='Search tables' onSearch={setQuery} />
                <Button
                    variant='minimal'
                    size='sm'
                    icon='refresh'
                    aria-label='Refresh tables'
                    loading={tablesRequest.isFetching}
                    onClick={() => void tablesRequest.refetch()}
                />
            </div>

            <ErrorNotice error={tablesRequest.error} />

            {tablesRequest.isPending && <Spinner className='size-4' role='status' aria-label='Loading tables' />}

            {tablesRequest.isSuccess && tables.length === 0 && (
                <Empty icon='database' title='No tables found' description='Check what the source login can access.' />
            )}

            {tables.length > 0 && (
                <SourceTableTree tables={tables} selected={selected} query={query} onSelect={open} />
            )}
        </div>
    )
}

interface FolderPanelProps {
    rid:      DataConnection.Source.Rid
    selected: string | null
}

/** The source's folders as a tree, from its root; picking one opens it in the content. */
function FolderPanel({ rid, selected }: FolderPanelProps) {
    const navigate = useNavigate()

    function open(prefix: string) {
        void navigate({ to: '/data-connection/sources/$rid', params: { rid }, search: { folder: prefix || '/' } })
    }

    return (
        <div className='py-3'>
            <SourceFolderTree rid={rid} selected={selected} onSelect={open} />
        </div>
    )
}

// The source and its type's definition: one selector, so the page subscribes to Data Connection once.
function getSourceWithDefinition(state: DataConnectionSDK.State, rid: DataConnection.Source.Rid) {
    const source = state.sources[rid]

    return [source, source && state.definitions[source.definitionId]] as const
}
