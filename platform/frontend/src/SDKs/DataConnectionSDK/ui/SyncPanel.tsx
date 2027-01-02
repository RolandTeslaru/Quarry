import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import type { DataConnection } from '@quarry/shared/domain'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { DataConnectionSDK } from '../sdk'
import { RunHistory } from './RunHistory'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { PanelItem, StackedDropdownMenu } from '@/components/StackedMenu'
import { ConfirmPanel } from '@/components/StackedMenu/ConfirmPanel'
import { useTask } from '@/hooks/useTask'

interface Props {
    source: DataConnection.Source
}

export function SyncPanel({ source }: Props) {
    const [selectedRid, setSelectedRid] = useState<DataConnection.Sync.Rid | null>(null)

    const [syncsByRid, [syncsRequest]] = DataConnectionSDK.useWith(
        state => state.syncs[source.rid] ?? {},
        query => [query.sync.list(source.rid)],
    )

    const syncs = Object.values(syncsByRid)

    const [task, withTask] = useTask()
    const selected = (selectedRid && syncsByRid[selectedRid]) || syncs[0]

    const runSync = withTask(async (sync: DataConnection.Sync) => {
        setSelectedRid(sync.rid)

        // Forced: whether the source has new data is invisible to Forge, so a sync's dataset never reads as out of date.
        await ForgeSDK.actions.build.start(sync.outputDatasetRid, true)
    })

    // One card: the syncs, then, under a line, the picked one's runs.
    return (
        <section className='surface-panel rounded-lg border border-border'>
            <div className='p-4'>
                <ErrorNotice error={syncsRequest.error} />

                {syncsRequest.isPending && <Spinner className='size-6' role='status' aria-label='Loading' />}

                {syncsRequest.isSuccess && syncs.length === 0 && (
                    <Empty
                        icon='exchange'
                        title='Choose what to bring in'
                        description='Create a sync for a table or SQL query. Each run produces a new dataset version.'
                    />
                )}

                {syncs.length > 0 && (
                    <ListView.Root>
                        <ListView.Header>
                            <ListView.Column>Sync</ListView.Column>
                            <ListView.Column className='w-36'>Schedule</ListView.Column>
                            <ListView.Column className='w-32'>Output</ListView.Column>
                            <ListView.Column className='w-32'><span className='sr-only'>Run</span></ListView.Column>
                            <ListView.Column className='w-14'><span className='sr-only'>Actions</span></ListView.Column>
                        </ListView.Header>
                        <ListView.Body>
                            {/* A row shows its runs under the list. */}
                            {syncs.map(sync => (
                                <ListView.Row key={sync.rid} onClick={() => setSelectedRid(sync.rid)}>
                                    <ListView.Cell>{sync.name}</ListView.Cell>
                                    <ListView.Cell secondary className='font-mono'>{sync.schedule ?? 'Manual'}</ListView.Cell>
                                    <ListView.Cell>
                                        <Link
                                            to='/library/$rid'
                                            params={{ rid: sync.outputDatasetRid }}
                                            onClick={event => event.stopPropagation()}
                                        >
                                            Open dataset
                                        </Link>
                                    </ListView.Cell>
                                    <ListView.Cell className='text-right'>
                                        <Button
                                            size='sm'
                                            icon='play'
                                            disabled={!sync.enabled || task.pending}
                                            onClick={() => runSync(sync)}
                                        >
                                            Run now
                                        </Button>
                                    </ListView.Cell>
                                    {/* The menu's clicks reach the row through its portal: they stop here. */}
                                    <ListView.Cell onClick={event => event.stopPropagation()}>
                                        <SyncMenu sync={sync} />
                                    </ListView.Cell>
                                </ListView.Row>
                            ))}
                        </ListView.Body>
                    </ListView.Root>
                )}
            </div>

            {selected && <RunHistory key={selected.rid} sync={selected} />}
        </section>
    )
}



interface SyncMenuProps {
    sync: DataConnection.Sync
}

function SyncMenu({ sync }: SyncMenuProps) {
    return (
        <StackedDropdownMenu
            align='end'
            trigger={<Button variant='minimal' size='sm' icon='more' aria-label={`${sync.name} actions`} />}
        >
            <PanelItem icon='trash' variant='destructive'
                panel={<DeletePanel sync={sync} />}
            >
                Delete…
            </PanelItem>
        </StackedDropdownMenu>
    )
}



function DeletePanel({ sync }: SyncMenuProps) {
    return (
        <ConfirmPanel
            confirmation={{
                title:        `Delete “${sync.name}”?`,
                description:  'Its dataset stays, with the data it has, but no longer updates. This can’t be undone.',
                approveLabel: 'Delete',
                intent:       'danger',
                onApprove:    () => DataConnectionSDK.actions.sync.delete(sync),
            }}
            showsError={false}
        />
    )
}
