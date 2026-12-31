import { useState, type ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { DateTime } from '@/components/DateTime'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { useTask } from '@/hooks/useTask'

interface Props {
    children: (actions: ReactNode, items: ReactNode) => ReactNode
}



export function Trash({ children }: Props) {

    const [selected, setSelected] = useState<Set<Library.Resource.Rid>>(new Set())
    const [task, withTask]         = useTask()

    const [, [trashRequest]] = LibrarySDK.useWith(
        () => null,
        query => [query.resource.listTrash],
    )

    const resources   = trashRequest.data ?? []
    const chosen      = resources.filter(resource => selected.has(resource.rid))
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

    function purge() {
        LibrarySDK.dialogs.resource.openPurge(chosen, () => setSelected(new Set()))
    }

    const actions = (
        <>
            <span className='type-secondary truncate'>
                {chosen.length > 0
                    ? `${chosen.length} of ${resources.length} selected`
                    : `Kept for ${Library.Resource.TRASH_RETENTION_DAYS} days, then purged`}
            </span>
            <Button icon='undo' disabled={chosen.length === 0} loading={task.pending} onClick={withTask(restore)}>
                Restore
            </Button>
            <Button intent='danger' icon='trash' disabled={chosen.length === 0 || task.pending} onClick={purge}>
                Purge
            </Button>
        </>
    )

    const items = (
        <>
            {trashRequest.isPending && <Spinner className='size-6' role='status' aria-label='Loading the trash' />}

            {trashRequest.error && <ErrorNotice error={trashRequest.error} />}

            {trashRequest.isSuccess && resources.length === 0 && (
                <Empty
                    icon='trash'
                    title='The trash is empty'
                    description={`Trashed projects, folders and datasets stay here for ${Library.Resource.TRASH_RETENTION_DAYS} days before they're purged.`}
                />
            )}

            {resources.length > 0 && (
                <ListView.Root>
                    <ListView.Header>
                        <ListView.Column className='w-10'>
                            <Checkbox checked={allSelected} aria-label='Select all' onCheckedChange={toggleAll} />
                        </ListView.Column>
                        <ListView.Column>Name</ListView.Column>
                        <ListView.Column className='w-56'>Trashed</ListView.Column>
                        <ListView.Column className='w-56'>Purged on</ListView.Column>
                    </ListView.Header>
                    <ListView.Body>
                        {resources.map(resource => (
                            <TrashRow
                                key={resource.rid}
                                resource={resource}
                                selected={selected.has(resource.rid)}
                                onToggle={() => toggle(resource.rid)}
                            />
                        ))}
                    </ListView.Body>
                </ListView.Root>
            )}
        </>
    )

    return children(actions, items)
}



interface TrashRowProps {
    resource: Library.Resource.Base
    selected: boolean
    onToggle: () => void
}



function TrashRow({ resource, selected, onToggle }: TrashRowProps) {
    const { trashedAt } = resource

    return (
        <ListView.Row onClick={onToggle}>
            <ListView.Cell>
                <Checkbox
                    checked={selected}
                    aria-label={`Select ${resource.name}`}
                    onClick={event => event.stopPropagation()}
                    onCheckedChange={onToggle}
                />
            </ListView.Cell>
            <ListView.Cell>
                <span className='flex min-w-0 items-center gap-2'>
                    <ResourceIcon type={resource.type} size='sm' />
                    <span className='truncate'>{resource.name}</span>
                </span>
            </ListView.Cell>
            <ListView.Cell secondary><DateTime value={trashedAt} /></ListView.Cell>
            <ListView.Cell secondary>
                <DateTime value={trashedAt && Library.Resource.getPurgeAt(trashedAt)} />
            </ListView.Cell>
        </ListView.Row>
    )
}
