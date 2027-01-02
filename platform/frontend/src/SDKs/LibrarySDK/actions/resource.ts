import { Library, type Platform } from '@quarry/shared/domain'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { QuerySDK } from '@/SDKs/QuerySDK/sdk'
import type { LibrarySDKImpl } from '../sdk'

// An app's list has less of a resource than the Library does.
type Summary = Pick<Library.Resource.Base, 'rid' | 'name' | 'parentRid'>

/** `LibrarySDK.actions.resource` */
export class ResourceActions extends ActionGroup<LibrarySDKImpl> {

    protected readonly log = log.withContext('Library.Actions.Resource')

    /**
     * A project's or folder's page opening in an app — its route's loader, on
     * enter. One request: the resource, the open recorded (audit).
     */
    public async open(rid: Library.Resource.Rid, application: Platform.Application.Id): Promise<Library.API.Resource.Open.Response> {
        const data = await Library.API.Resource.open(api, rid, { application })

        this.sdk.setState(state => {
            state.resources[rid] = data.resource
        })

        void AuditSDK.invalidate(AuditSDK.query.recents(application))

        return data
    }

    /** By RID: one that's trashed, or that the user can't discover, is missing. */
    public async getMany(rids: Library.Resource.Rid[]): Promise<Record<Library.Resource.Rid, Library.Resource.Base>> {
        const data = await Library.API.Resource.getMany(api, { rids })

        const resources: Record<Library.Resource.Rid, Library.Resource.Base> = {}

        for (const resource of data.resources)
            resources[resource.rid] = resource

        this.sdk.setState(state => {
            Object.assign(state.resources, resources)
        })

        return resources
    }

    /** Under another project or folder. The server refuses a cycle, or a parent the user can't write to. */
    public async move(resource: Summary, parentRid: Library.Resource.Rid): Promise<void> {
        try {
            await Library.API.Resource.move(api, resource.rid, { parentRid })

            this.sdk.setState(({ resources }) => {
                if (resource.rid in resources)
                    resources[resource.rid].parentRid = parentRid
            })

            this.refreshEverywhere()

            NotificationSDK.toast.success(`Moved ${resource.name}`)
        } catch (error) {
            this.log.error('move failed', describeError(error))
            NotificationSDK.toast.error(`Couldn't move ${resource.name}`, { description: errorMessage(error) })

            throw error
        }
    }

    /** The server refuses a name a sibling already has, or a resource the user can't write to; the caller shows why. */
    public async rename(resource: Summary, request: Library.API.Resource.Rename.Request): Promise<void> {
        await Library.API.Resource.rename(api, resource.rid, request)

        // An app's list can have one the Library hasn't read.
        this.sdk.setState(({ resources }) => {
            if (resource.rid in resources)
                resources[resource.rid].name = request.name
        })

        this.refreshEverywhere()
    }

    /** With everything under it: out of every list, path and lineage read, into the trash until it's purged. */
    public async trash(resource: Summary): Promise<void> {
        try {
            await Library.API.Resource.trash(api, resource.rid)

            this.refreshEverywhere()

            NotificationSDK.toast.success(`Moved ${resource.name} to the trash`)
        } catch (error) {
            this.log.error('trash failed', describeError(error))
            NotificationSDK.toast.error(`Couldn't move ${resource.name} to the trash`, { description: errorMessage(error) })

            throw error
        }
    }

    /** The whole trash, so selecting all of it means all: only a huge one takes more than one request. */
    public async listTrash(): Promise<Library.Resource.Base[]> {
        const resources: Library.Resource.Base[] = []

        let offset: number | null = 0

        while (offset !== null) {
            const page: Library.API.Resource.ListTrash.Response = await Library.API.Resource.listTrash(api, { offset })

            resources.push(...page.items)
            offset = page.nextOffset
        }

        return resources
    }

    /** Back where they were, with everything under them: in every list, path and lineage read again. */
    public async restore(resources: Library.Resource.Base[]): Promise<void> {
        const label = getLabel(resources)

        try {
            await Library.API.Resource.restore(api, { rids: resources.map(resource => resource.rid) })

            this.refreshEverywhere()

            NotificationSDK.toast.success(`Restored ${label}`)
        } catch (error) {
            this.log.error('restore failed', describeError(error))
            NotificationSDK.toast.error(`Couldn't restore ${label}`, { description: errorMessage(error) })

            throw error
        }
    }

    /** What trashing or purging these takes with it, and the live resources outside them that it breaks. */
    public async getImpact(rids: Library.Resource.Rid[]): Promise<Library.API.Resource.Impact.Response> {
        return Library.API.Resource.getImpact(api, { rids })
    }

    /** Deleted for good, with everything under them; a type without a purge yet is refused (501). */
    public async purge(resources: Library.Resource.Base[]): Promise<void> {
        const label = getLabel(resources)

        try {
            await Library.API.Resource.purge(api, { rids: resources.map(resource => resource.rid) })

            this.refreshEverywhere()

            NotificationSDK.toast.success(`Purged ${label}`)
        } catch (error) {
            this.log.error('purge failed', describeError(error))
            NotificationSDK.toast.error(`Couldn't purge ${label}`, { description: errorMessage(error) })

            throw error
        }
    }

    /** A whole folder: the explorer shows it without pages, and only a huge one takes more than one request. */
    public async listChildren(rid: Library.Resource.Rid): Promise<Library.Resource.Base[]> {
        const children: Library.Resource.Base[] = []

        let offset: number | null = 0

        while (offset !== null) {
            const page: Library.API.Resource.ListChildren.Response = await Library.API.Resource.listChildren(api, rid, { offset })

            children.push(...page.items)
            offset = page.nextOffset
        }

        this.sdk.setState(state => {
            state.children[rid] = children.map(resource => resource.rid)

            for (const resource of children)
                state.resources[resource.rid] = resource
        })

        return children
    }

    public async getPath(rid: Library.Resource.Rid): Promise<Library.API.Resource.Path.Response> {
        const data = await Library.API.Resource.getPath(api, rid)

        this.sdk.setState(state => {
            state.paths[rid] = data.path.map(resource => resource.rid)

            for (const resource of data.path)
                state.resources[resource.rid] = resource
        })

        return data
    }

    // Any app can show the resource, so every query is out of date; only what's on screen reloads at once.
    // Not the ones that skip a window focus too: reloading those reruns SQL, or opens an IDE session.
    private refreshEverywhere(): void {
        void QuerySDK.client.invalidateQueries({
            predicate: query => !query.observers.some(observer => observer.options.refetchOnWindowFocus === false),
        })
    }
}

// A toast's subject: the resource's name, or how many.
function getLabel(resources: Library.Resource.Base[]): string {
    if (resources.length === 1)
        return resources[0].name

    return `${resources.length} items`
}
