import { useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Table } from '@quarry/standard-ui/foundations/table'
import { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { DateTime } from '@/components/DateTime'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { useTask } from '@/hooks/useTask'

// What's in the trash, newest first: pick some, then restore or purge them.
export function TrashTab() {
    const [selected, setSelected] = useState<Set<Library.Resource.Rid>>(new Set())
    const [task, withTask] = useTask()

    const [, [trashRequest]] = LibrarySDK.useWith(
        () => null,
        query => [query.trash],
    )

    const resources = trashRequest.data?.resources ?? []
    const chosen = resources.filter(resource => selected.has(resource.rid))
    const allSelected = resources.length > 0 && chosen.length === resources.length

    function toggle(rid: Library.Resource.Rid) {
        const next = new Set(selected)

        if (next.has(rid))
            next.delete(rid)
        else
            next.add(rid)

        setSelected(next)
    }

    function toggleAll() {
        if (allSelected) {
            setSelected(new Set())

            return
        }

        setSelected(new Set(resources.map(resource => resource.rid)))
    }

    async function restore() {
        await LibrarySDK.actions.resource.restore(chosen)

        setSelected(new Set())
    }

    async function purge() {
        await LibrarySDK.actions.resource.purge(chosen)

        setSelected(new Set())
    }

    if (trashRequest.isPending)
        return <Spinner className='mx-6 size-6' role='status' aria-label='Loading the trash' />

    if (trashRequest.error)
        return (
            <div className='px-6 pb-6'>
                <ErrorNotice error={trashRequest.error} />
            </div>
        )

    if (resources.length === 0)
        return (
            <div className='px-6 pb-6'>
                <Empty
                    icon='trash'
                    title='The trash is empty'
                    description={`Trashed projects, folders and datasets stay here for ${Library.Resource.TRASH_RETENTION_DAYS} days before they're purged.`}
                />
            </div>
        )

    return (
        <div className='flex flex-col gap-3 px-6 pb-6'>
            <div className='flex h-8 items-center gap-2'>
                <span className='type-secondary mr-auto'>
                    {chosen.length > 0
                        ? `${chosen.length} of ${resources.length} selected`
                        : `Kept for ${Library.Resource.TRASH_RETENTION_DAYS} days, then purged`}
                </span>
                <Button icon='undo' disabled={chosen.length === 0} loading={task.pending} onClick={withTask(restore)}>
                    Restore
                </Button>
                <Button intent='danger' icon='trash' disabled={chosen.length === 0} loading={task.pending} onClick={withTask(purge)}>
                    Purge
                </Button>
            </div>

            <Table.Root>
                <Table.Header>
                    <Table.Row>
                        <Table.Head className='w-8'>
                            <Checkbox checked={allSelected} aria-label='Select all' onCheckedChange={toggleAll} />
                        </Table.Head>
                        <Table.Head>Name</Table.Head>
                        <Table.Head>Trashed</Table.Head>
                        <Table.Head>Purged on</Table.Head>
                    </Table.Row>
                </Table.Header>
                <Table.Body>
                    {resources.map(resource => (
                        <TrashRow
                            key={resource.rid}
                            resource={resource}
                            selected={selected.has(resource.rid)}
                            onToggle={() => toggle(resource.rid)}
                        />
                    ))}
                </Table.Body>
            </Table.Root>
        </div>
    )
}

interface TrashRowProps {
    resource: Library.Resource.Base
    selected: boolean
    onToggle: () => void
}

// Clicking anywhere on the row selects it.
function TrashRow({ resource, selected, onToggle }: TrashRowProps) {
    // Listed only while trashed.
    const trashedAt = resource.trashedAt!

    return (
        <Table.Row data-state={selected ? 'selected' : undefined} className='cursor-pointer' onClick={onToggle}>
            <Table.Cell>
                <Checkbox
                    checked={selected}
                    aria-label={`Select ${resource.name}`}
                    onClick={event => event.stopPropagation()}
                    onCheckedChange={onToggle}
                />
            </Table.Cell>
            <Table.Cell>
                <span className='flex items-center gap-2'>
                    <ResourceIcon type={resource.type} size='xs' />
                    {resource.name}
                </span>
            </Table.Cell>
            <Table.Cell><DateTime value={trashedAt} /></Table.Cell>
            <Table.Cell><DateTime value={Library.Resource.getPurgeAt(trashedAt)} /></Table.Cell>
        </Table.Row>
    )
}
