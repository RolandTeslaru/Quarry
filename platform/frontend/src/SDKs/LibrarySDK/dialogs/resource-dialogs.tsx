import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import type { UseQueryResult } from '@tanstack/react-query'
import { AlertDialog } from '@quarry/standard-ui/foundations/alertDialog'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Library } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { RESOURCE_TYPE_LABELS } from '@/routes/shell.layout/components/apps'
import { LibrarySDK } from '../sdk'

// The rename request, with what the form says when the name is missing.
const RenameSchema = Library.API.Resource.Rename.Request.extend({
    name: z.string().trim().min(1, 'Name it').pipe(Library.Resource.Name),
})

type RenameInput  = z.input<typeof RenameSchema>
type RenameOutput = z.output<typeof RenameSchema>

/** An app whose own lists hold the resource passes its rename action, which refreshes them too. */
export function openRenameResourceDialog<T extends Library.Resource.Base>(
    resource: T,
    rename: (resource: T, request: Library.API.Resource.Rename.Request) => Promise<void> =
        (resource, request) => LibrarySDK.actions.resource.rename(resource, request),
) {
    DialogSDK.actions.push(`rename-resource-${resource.rid}`, dialog => (
        <RenameResourceDialog resource={resource} rename={request => rename(resource, request)} dialog={dialog} />
    ))
}

interface RenameResourceDialogProps {
    resource: Library.Resource.Base
    rename:   (request: Library.API.Resource.Rename.Request) => Promise<void>
    dialog:   DialogSDK.TemplateProps
}

function RenameResourceDialog({ resource, rename, dialog }: RenameResourceDialogProps) {
    const form = useForm<RenameInput, unknown, RenameOutput>({
        resolver:      zodResolver(RenameSchema),
        defaultValues: { name: resource.name },
    })

    const submitting = form.formState.isSubmitting

    async function submit(values: RenameOutput) {
        try {
            await rename(values)

            DialogSDK.actions.pop(dialog.entry.dialogId)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <DialogSDK.Template {...dialog} dismissible={!submitting} className='w-[min(520px,calc(100vw-32px))]'>
            <Dialog.Header>
                <Dialog.Title>Rename “{resource.name}”</Dialog.Title>
            </Dialog.Header>
            <Dialog.Description className='sr-only'>Enter a new name, then choose rename.</Dialog.Description>

            <Form.Root {...form}>
                <form onSubmit={form.handleSubmit(submit)} autoComplete='off' className='flex min-h-0 flex-col'>
                    <Dialog.Body>
                        <fieldset disabled={submitting} className='flex flex-col gap-4'>
                            <Form.Field control={form.control} name='name' render={({ field }) => (
                                <Form.Item>
                                    <Form.Label>Name</Form.Label>
                                    <Form.Control>
                                        <Input {...field} autoFocus onFocus={event => event.currentTarget.select()} />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )} />
                        </fieldset>

                        <ErrorNotice error={form.formState.errors.root?.message ?? null} />
                    </Dialog.Body>

                    <Dialog.Footer>
                        <Dialog.Cancel disabled={submitting}>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary' loading={submitting}>
                            Rename
                        </Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}

/**
 * Asks before trashing: what goes with it, and what stops working until it's restored. An app whose own lists
 * hold the resource passes its trash action, which refreshes them too.
 */
export function openTrashResourceDialog<T extends TrashedResource>(
    resource: T,
    trash: (resource: T) => Promise<void> = resource => LibrarySDK.actions.resource.trash(resource),
) {
    DialogSDK.actions.push(`trash-resource-${resource.rid}`, dialog => (
        <TrashResourceDialog resource={resource} trash={() => trash(resource)} dialog={dialog} />
    ))
}

/** Asks before purging, which can't be undone: what goes with them, and what stays broken. */
export function openPurgeResourcesDialog(resources: Library.Resource.Base[], onPurged?: () => void) {
    DialogSDK.actions.push('purge-resources', dialog => (
        <PurgeResourcesDialog resources={resources} onPurged={onPurged} dialog={dialog} />
    ))
}

// What trashing needs of it: a list's summary of a resource will do.
type TrashedResource = Pick<Library.Resource.Base, 'rid' | 'name' | 'type' | 'parentRid'>

interface TrashResourceDialogProps {
    resource: TrashedResource
    trash:    () => Promise<void>
    dialog:   DialogSDK.TemplateProps
}

function TrashResourceDialog({ resource, trash, dialog }: TrashResourceDialogProps) {
    const [, [impactRequest]] = LibrarySDK.useWith(
        () => null,
        query => [query.resource.getImpact([resource.rid])],
    )

    // A project or folder takes what's in it along: "they", not "it".
    const words = Library.Resource.CONTAINERS.includes(resource.type)
        ? { subject: 'It and everything in it leave', them: 'them', theyre: 'they’re' }
        : { subject: 'It leaves', them: 'it', theyre: 'it’s' }

    return (
        <DialogSDK.AlertTemplate
            {...dialog}
            type='warning'
            className='w-[min(560px,calc(100vw-32px))]'
            approveLabel='Move to trash'
            approveDisabled={impactRequest.isPending}
            // The action reports its own failure.
            onApprove={() => void trash().catch(() => {})}
        >
            <AlertDialog.Title>Move “{resource.name}” to the trash?</AlertDialog.Title>
            <AlertDialog.Description>
                {words.subject} the Library, and nothing can use {words.them}. You can restore {words.them} from the trash
                for {Library.Resource.TRASH_RETENTION_DAYS} days; after that, {words.theyre} purged for good.
            </AlertDialog.Description>

            <ImpactLists
                request={impactRequest}
                roots={[resource]}
                contentsTitle='Also moved to the trash'
                brokenTitle='Stops working'
                brokenNote='These use it, and break until it’s restored.'
            />
        </DialogSDK.AlertTemplate>
    )
}

interface PurgeResourcesDialogProps {
    resources: Library.Resource.Base[]
    onPurged?: () => void
    dialog:    DialogSDK.TemplateProps
}

function PurgeResourcesDialog({ resources, onPurged, dialog }: PurgeResourcesDialogProps) {
    const [, [impactRequest]] = LibrarySDK.useWith(
        () => null,
        query => [query.resource.getImpact(resources.map(resource => resource.rid))],
    )

    const subject = resources.length === 1 ? `“${resources[0].name}”` : `${resources.length} items`

    return (
        <DialogSDK.AlertTemplate
            {...dialog}
            type='danger'
            className='w-[min(560px,calc(100vw-32px))]'
            approveLabel='Purge now'
            approveDisabled={impactRequest.isPending}
            // The action reports its own failure.
            onApprove={() => void LibrarySDK.actions.resource.purge(resources).then(onPurged).catch(() => {})}
        >
            <AlertDialog.Title>Purge {subject} now?</AlertDialog.Title>
            <AlertDialog.Description>
                {resources.length === 1 ? 'It' : 'They'} and everything in {resources.length === 1 ? 'it' : 'them'} are
                deleted for good: data, files and history. This can’t be undone, and nothing purged can be restored.
            </AlertDialog.Description>

            <ImpactLists
                request={impactRequest}
                roots={resources}
                contentsTitle='Also purged'
                brokenTitle='Stays broken'
                brokenNote='These use something being purged, and stay broken until they’re pointed elsewhere.'
            />
        </DialogSDK.AlertTemplate>
    )
}

interface ImpactListsProps {
    request:       UseQueryResult<Library.API.Resource.Impact.Response>
    roots:         Pick<Library.Resource.Base, 'rid'>[]
    contentsTitle: string
    brokenTitle:   string
    brokenNote:    string
}

// What's under the roots, and what outside them breaks; a list only if it has something.
function ImpactLists({ request, roots, contentsTitle, brokenTitle, brokenNote }: ImpactListsProps) {
    if (request.isPending) {
        return (
            <div className='mt-4 flex items-center gap-2'>
                <Spinner className='size-4' role='status' aria-label='Checking what goes with it' />
                <span className='type-secondary'>Checking what goes with it…</span>
            </div>
        )
    }

    if (request.error)
        return <ErrorNotice error={request.error} />

    const rootRids = new Set(roots.map(root => root.rid))
    const contents = request.data.resources.filter(resource => !rootRids.has(resource.rid))

    return (
        <div className='mt-4 flex flex-col gap-4'>
            {contents.length > 0 && <ResourceList title={contentsTitle} resources={contents} />}
            {request.data.broken.length > 0 && (
                <ResourceList title={brokenTitle} note={brokenNote} resources={request.data.broken} />
            )}
        </div>
    )
}

interface ResourceListProps {
    title:     string
    note?:     string
    resources: Library.Resource.Base[]
}

// Its own scroll past a few rows: an alert has no scrolling body.
function ResourceList({ title, note, resources }: ResourceListProps) {
    return (
        <section className='flex flex-col gap-1.5'>
            <h3 className='type-label'>{title} ({resources.length})</h3>
            {note && <p className='type-secondary'>{note}</p>}

            <div className='max-h-40 overflow-y-auto'>
                <ListView.Root size='sm'>
                    <ListView.Body>
                        {resources.map(resource => (
                            <ListView.Row key={resource.rid}>
                                <ListView.Cell>
                                    <span className='flex min-w-0 items-center gap-2'>
                                        <ResourceIcon type={resource.type} size='xs' />
                                        <span className='truncate'>{resource.name}</span>
                                    </span>
                                </ListView.Cell>
                                <ListView.Cell secondary className='w-32'>{RESOURCE_TYPE_LABELS[resource.type]}</ListView.Cell>
                            </ListView.Row>
                        ))}
                    </ListView.Body>
                </ListView.Root>
            </div>
        </section>
    )
}
