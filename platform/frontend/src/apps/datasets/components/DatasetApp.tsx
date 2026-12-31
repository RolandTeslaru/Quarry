import { useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Icon } from '@quarry/standard-ui/icons'
import { Foundations, type Dataset } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { errorMessage } from '@/SDKs/api'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { DatasetPreviewSDK } from '@/SDKs/DatasetPreviewSDK/sdk'
import { DatasetPreview } from '@/SDKs/DatasetsSDK/ui/DatasetPreview'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { number } from '@/utils/format'
import { datasetsApp } from '../definition'
import { DatasetAbout } from './DatasetAbout'
import { DatasetColumns } from './DatasetColumns'
import { TransactionHistoryTimeline } from './TransactionHistoryTimeline'

interface Props {
    rid: Dataset.Rid
}

/** The dataset app: its details in the left sidebar, a version's rows in the content, its history in the right sidebar to pick that version from. */
export function DatasetApp({ rid }: Props) {
    const [sequence, setSequence] = useState<Dataset.Sequence | undefined>()
    const historyOpen = DatasetPreviewSDK.useStore(state => state.historyOpen)

    const [dataset, [datasetRequest, versionRequest, previewRequest]] = DatasetsSDK.useWith(
        state => state.datasets[rid],
        query => [query.dataset.get(rid), query.dataset.getVersion(rid), query.dataset.preview(rid, sequence)],
    )

    const version = versionRequest.data?.version
    const preview = previewRequest.data

    function refresh() {
        void datasetRequest.refetch()
        void versionRequest.refetch()
        void previewRequest.refetch()
        void DatasetsSDK.invalidate(DatasetsSDK.query.dataset.getHistory(rid))
        void DatasetsSDK.invalidate(DatasetsSDK.query.dataset.getLatestTransaction(rid))
        void ForgeSDK.invalidate(ForgeSDK.query.recipe.getCurrent(rid))
        void ForgeSDK.invalidate(ForgeSDK.query.recipe.getStaleness([rid], Foundations.MAIN_BRANCH))
    }

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={datasetsApp.glyph} />
                    <App.Nav.Rows>
                        <ResourceBreadcrumbs rid={rid} />
                        <App.Nav.Menubar>
                            <Menubar.Menu>
                                <Menubar.Trigger>File</Menubar.Trigger>
                                <Menubar.Content>
                                    <Menubar.Item onSelect={() => DatasetsSDK.dialogs.dataset.openUpload({ datasetRid: rid })}>
                                        <Icon name='upload' />
                                        Upload file…
                                    </Menubar.Item>
                                    <Menubar.Item onSelect={refresh}>
                                        <Icon name='refresh' />
                                        Refresh
                                    </Menubar.Item>
                                </Menubar.Content>
                            </Menubar.Menu>

                            <Menubar.Menu>
                                <Menubar.Trigger>Schema</Menubar.Trigger>
                                <Menubar.Content>
                                    <SchemaItems rid={rid} version={version} />
                                </Menubar.Content>
                            </Menubar.Menu>

                            <Menubar.Menu>
                                <Menubar.Trigger>History</Menubar.Trigger>
                                <Menubar.Content>
                                    <Menubar.Item onSelect={() => DatasetPreviewSDK.actions.openHistory()}>
                                        <Icon name='history' />
                                        Show history
                                    </Menubar.Item>
                                </Menubar.Content>
                            </Menubar.Menu>
                        </App.Nav.Menubar>
                    </App.Nav.Rows>
                </App.Nav.Start>

                <App.Nav.End>
                    <Button
                        variant='minimal'
                        icon='panel-stats'
                        aria-label={historyOpen ? 'Hide history panel' : 'Show history panel'}
                        aria-pressed={historyOpen}
                        onClick={() => historyOpen ? DatasetPreviewSDK.actions.closeHistory() : DatasetPreviewSDK.actions.openHistory()}
                    />
                </App.Nav.End>
            </App.Nav>

            <App.LeftSidebar className='w-96'>
                <Tabs.Root defaultValue='about' className='gap-0'>
                    <Tabs.List variant='underline' className='border-b border-border px-3' aria-label='Dataset details'>
                        <Tabs.Trigger value='about'>About</Tabs.Trigger>
                        <Tabs.Trigger value='columns'>Columns</Tabs.Trigger>
                    </Tabs.List>

                    <Tabs.Content value='about'>
                        {dataset && <DatasetAbout dataset={dataset} version={version} />}
                    </Tabs.Content>

                    <Tabs.Content value='columns'>
                        {version && <DatasetColumns rid={rid} version={version} />}
                    </Tabs.Content>
                </Tabs.Root>
            </App.LeftSidebar>

            <App.Content >
                <App.Content.Toolbar>
                    <span className='text-sm font-medium'>{dataset?.name ?? 'Preview'}</span>
                    <span className='text-xs text-muted-foreground'>
                        {dataset && sequence === undefined && `Latest · version ${number(dataset.lastSequence)}`}
                        {dataset && sequence !== undefined && `Version ${number(sequence)} of ${number(dataset.lastSequence)}`}
                    </span>

                    {sequence !== undefined && (
                        <Button size='sm' variant='minimal' onClick={() => setSequence(undefined)}>
                            Back to latest
                        </Button>
                    )}

                    {preview?.schema && (
                        <span className='ml-auto text-xs text-muted-foreground'>
                            Showing {number(preview.rows.length)} rows · {number(preview.schema.columns.length)} columns
                        </span>
                    )}
                </App.Content.Toolbar>

                <ErrorNotice error={datasetRequest.error ?? versionRequest.error} />

                <div className='min-h-0 flex-1'>
                    <DatasetPreview rid={rid} sequence={sequence} />
                </div>
            </App.Content>

            {historyOpen && (
                <App.RightSidebar className='flex flex-col'>
                    <div className='flex h-10 shrink-0 items-center border-b border-border px-3'>
                        <h2 className='type-section-title'>History</h2>
                    </div>

                    <TransactionHistoryTimeline rid={rid} selected={sequence} onSelect={setSequence} />
                </App.RightSidebar>
            )}
        </App.Overlay>
    )
}

interface SchemaItemsProps {
    rid:  Dataset.Rid
    version: Dataset.Version | undefined
}

// Raw files: apply a schema, starting from the one detected from them. One already applied: edit it, or remove it so
// the files read as raw files again. Parquet's is its files' own, so there's nothing to edit or remove.
function SchemaItems({ rid, version }: SchemaItemsProps) {
    async function remove() {
        try {
            const { sequence } = await DatasetsSDK.actions.dataset.removeSchema(rid)

            NotificationSDK.toast.success('Schema removed', { description: `Version ${sequence} reads the files as raw files.` })
        }
        catch (error) {
            NotificationSDK.toast.error("Couldn't remove the schema", { description: errorMessage(error) })
        }
    }

    if (!version?.schema) {
        return (
            <Menubar.Item disabled={!version?.files.length} onSelect={() => DatasetsSDK.dialogs.dataset.openApplySchema({ datasetRid: rid })}>
                <Icon name='th-derived' />
                Apply schema…
            </Menubar.Item>
        )
    }

    const parquet = version.schema.reader.format === 'parquet'

    return (
        <>
            <Menubar.Item
                disabled={parquet}
                title={parquet ? 'Parquet files carry their own schema' : undefined}
                onSelect={() => DatasetsSDK.dialogs.dataset.openEditSchema({ datasetRid: rid })}
            >
                <Icon name='th-derived' />
                Edit schema…
            </Menubar.Item>
            <Menubar.Item disabled={parquet} onSelect={() => void remove()}>
                <Icon name='cross' />
                Remove schema
            </Menubar.Item>
        </>
    )
}
