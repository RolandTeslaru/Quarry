import { Link } from '@tanstack/react-router'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Table } from '@quarry/standard-ui/foundations/table'
import { Icon } from '@quarry/standard-ui/icons'
import type { Forge } from '@quarry/shared/domain'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { getTriggerLabel } from '@/SDKs/ForgeSDK/ui/scheduleTriggers'
import { DateTime } from '@/components/DateTime'
import { ResourceIcon } from '@/components/ResourceIcon'
import { TargetResource } from './BuildTable'

interface ScheduleTableProps {
    schedules: Forge.Schedule[]
}

/** Schedules by name: when each fires, what it builds, whether it's on, how its last firing went, and what it offers. */
export function ScheduleTable({ schedules }: ScheduleTableProps) {
    return (
        <Table.Root>
            <Table.Header>
                <Table.Row>
                    <Table.Head>Name</Table.Head>
                    <Table.Head>Fires</Table.Head>
                    <Table.Head>Builds</Table.Head>
                    <Table.Head>Status</Table.Head>
                    <Table.Head>Last fired</Table.Head>
                    <Table.Head className='w-0'><span className='sr-only'>Actions</span></Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {schedules.map(schedule => (
                    <Table.Row key={schedule.rid}>
                        <Table.Cell>
                            {/* A link's look; a schedule has no page, so it opens its editor. */}
                            <button
                                type='button'
                                className='resource-link cursor-pointer text-primary hover:underline'
                                onClick={() => ForgeSDK.dialogs.schedule.openEdit(schedule)}
                            >
                                <ResourceIcon type='schedule' />
                                {schedule.name}
                            </button>
                        </Table.Cell>
                        <Table.Cell>{getTriggerLabel(schedule.trigger)}</Table.Cell>
                        <Table.Cell>
                            <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                                {schedule.target.resourceRids.map(rid => <TargetResource key={rid} rid={rid} />)}
                                {schedule.target.type === 'upstream' && <span className='type-secondary'>and upstream</span>}
                            </div>
                        </Table.Cell>
                        <Table.Cell>
                            {schedule.paused
                                ? <Badge variant='secondary'>Paused</Badge>
                                : <Badge variant='success'>Active</Badge>}
                        </Table.Cell>
                        <Table.Cell className='whitespace-nowrap'>
                            <LastFiring firing={schedule.lastFiring} />
                        </Table.Cell>
                        <Table.Cell className='w-0'>
                            <ScheduleMenu schedule={schedule} />
                        </Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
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

    return (
        <Link to='/forge/builds/$rid' params={{ rid: firing.buildRid }} className='text-primary hover:underline'>
            <DateTime value={firing.at} />
        </Link>
    )
}
