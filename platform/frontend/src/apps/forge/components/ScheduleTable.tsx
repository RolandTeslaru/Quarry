import { Link } from '@tanstack/react-router'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { Forge } from '@quarry/shared/domain'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { getTriggerLabel } from '@/SDKs/ForgeSDK/ui/scheduleTriggers'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { Empty } from '@/components/Empty'
import { ListView } from '@/components/ListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { TargetResource } from './BuildTable'

const COLUMNS: DataListView.Column<Forge.API.Schedule.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Fires', className: 'w-44' },
    { label: 'Builds' },
    { label: 'Last fired', className: 'w-44' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

/**
 * The schedules the user can see, a paused one marked: when each fires, what it builds, how its last firing went, and
 * what it offers. A schedule has no page: its row opens its editor, if the editor can build its target (see
 * ScheduleMenu).
 */
export function ScheduleTable() {
    const list = DataListView.useList(Forge.API.Schedule.List.Request)

    const [, [request]] = ForgeSDK.useWith(
        () => null,
        query => [query.schedule.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Toolbar>
                <DataListView.Search placeholder='Search schedules…' />
            </DataListView.Toolbar>

            <DataListView.Table
                onCard
                aria-label='Schedules'
                items={request.data?.schedules}
                columns={COLUMNS}
                empty={
                    <Empty
                        icon='calendar'
                        title='No schedules yet'
                        description='A schedule builds datasets on its own: at set times, or when other datasets change.'
                        action={<Button icon='plus' onClick={() => ForgeSDK.dialogs.schedule.openCreate()}>New schedule</Button>}
                    />
                }
            >
                {schedule => (
                    <ListView.Row
                        key={schedule.rid}
                        onClick={schedule.target.type === 'connecting' ? undefined : () => ForgeSDK.dialogs.schedule.openEdit(schedule)}
                    >
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ResourceIcon type='schedule' size='sm' />
                                <span className='truncate'>{schedule.name}</span>
                                {schedule.paused && <Badge variant='secondary'>Paused</Badge>}
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{getTriggerLabel(schedule.trigger)}</ListView.Cell>
                        <ListView.Cell>
                            <div className='flex items-center gap-x-3'>
                                {schedule.target.resourceRids.map(rid => <TargetResource key={rid} rid={rid} />)}
                                {schedule.target.type === 'upstream' && <span className='type-secondary'>and upstream</span>}
                            </div>
                        </ListView.Cell>
                        <ListView.Cell secondary>
                            <LastFiring firing={schedule.lastFiring} />
                        </ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <ScheduleMenu schedule={schedule} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

interface ScheduleMenuProps {
    schedule: Forge.Schedule
}

/**
 * What a row offers: editing it, pausing or resuming it, firing it now, and trashing it. A connecting target, made
 * through the API, isn't editable here: the editor builds manual and upstream ones only. Each action reports its own
 * failure.
 */
function ScheduleMenu({ schedule }: ScheduleMenuProps) {
    const editable = schedule.target.type !== 'connecting'

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${schedule.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item disabled={!editable} onSelect={() => ForgeSDK.dialogs.schedule.openEdit(schedule)}>
                    <Icon name='edit' />
                    Edit…
                </DropdownMenu.Item>
                {schedule.paused
                    ? (
                        <DropdownMenu.Item onSelect={() => void ForgeSDK.actions.schedule.resume(schedule).catch(() => {})}>
                            <Icon name='play' />
                            Resume
                        </DropdownMenu.Item>
                    )
                    : (
                        <DropdownMenu.Item onSelect={() => void ForgeSDK.actions.schedule.pause(schedule).catch(() => {})}>
                            <Icon name='pause' />
                            Pause
                        </DropdownMenu.Item>
                    )}
                <DropdownMenu.Item onSelect={() => void ForgeSDK.actions.schedule.run(schedule).catch(() => {})}>
                    <Icon name='build' />
                    Run now
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={() => ForgeSDK.dialogs.schedule.openTrash(schedule)}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}

interface LastFiringProps {
    firing: Forge.Schedule.Firing | null
}

/** When it last fired: the build it started, or why it started none. */
function LastFiring({ firing }: LastFiringProps) {
    if (!firing)
        return <span className='type-secondary'>Never</span>

    if (firing.outcome === 'failed')
        return (
            <span className='text-destructive' title={firing.message ?? undefined}>
                <DateTime value={firing.at} /> · Failed
            </span>
        )

    if (!firing.buildRid)
        return <DateTime value={firing.at} />

    // Following it doesn't also open the row.
    return (
        <Link
            to='/forge/builds/$rid'
            params={{ rid: firing.buildRid }}
            className='text-primary hover:underline'
            onClick={event => event.stopPropagation()}
        >
            <DateTime value={firing.at} />
        </Link>
    )
}
