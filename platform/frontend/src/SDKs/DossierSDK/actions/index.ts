import type { JSONContent } from '@tiptap/core'
import { isAxiosError } from 'axios'
import { Dossier, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { DossierSDK, DossierSDKImpl } from '../sdk'

import API = Dossier.API

const AUTOSAVE_DELAY_MS = 1_000

export class DossierActions extends ActionGroup<DossierSDKImpl> {

    protected readonly log = log.withContext('Dossier.Actions')



    private readonly timers = new Map<Dossier.Rid, ReturnType<typeof setTimeout>>()



    private readonly saves = new Map<Dossier.Rid, Promise<void>>()



    public list(): Promise<API.List.Response> {
        return API.list(api)
    }



    public get(rid: Dossier.Rid): Promise<API.Get.Response> {
        return API.get(api, rid)
    }



    public async open(rid: Dossier.Rid, application: Platform.Application.Id): Promise<API.Open.Response> {

        await this.flush(rid)

        const data = await API.open(api, rid, { application })

        this.sdk.setState(state => {
            const status = state.documents[rid]?.status

            if (data.canWrite && (status === 'failed' || status === 'conflict'))
                return

            state.documents[rid] = {
                content:  data.dossier.content,
                revision: data.dossier.revision,
                canWrite: data.canWrite,
                status:   'saved',
            }
        })

        const audit = SDK.get<AuditSDKImpl>('Audit')

        void audit.invalidate(audit.query.recents(application))

        return data
    }



    public async create(request: API.Create.Request): Promise<Dossier> {

        try {
            const { dossier } = await API.create(api, request)

            const library = SDK.get<LibrarySDKImpl>('Library')

            await Promise.all([
                library.invalidate(library.query.children(request.parentRid)),
                this.sdk.invalidate(this.sdk.query.dossiers),
            ])

            return dossier
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the dossier", {
                description: errorMessage(error),
            })

            throw error
        }
    }



    public edit(rid: Dossier.Rid, content: JSONContent): void {

        this.sdk.setState(state => {
            state.documents[rid].content = content

            if (state.documents[rid].status !== 'conflict')
                state.documents[rid].status = 'edited'
        })

        clearTimeout(this.timers.get(rid))

        const timer = setTimeout(() => void this.flush(rid), AUTOSAVE_DELAY_MS)

        this.timers.set(rid, timer)
    }



    public async flush(rid: Dossier.Rid): Promise<void> {

        clearTimeout(this.timers.get(rid))
        this.timers.delete(rid)

        // Each write replaces the whole document. Finish the previous one before taking the next snapshot.
        while (this.saves.has(rid))
            await this.saves.get(rid)

        const document = this.sdk.state.documents[rid]

        if (!document || document.status === 'saved' || document.status === 'conflict')
            return

        const saving = this.save(rid, document)

        this.saves.set(rid, saving)

        try {
            await saving
        }
        finally {
            if (this.saves.get(rid) === saving)
                this.saves.delete(rid)
        }
    }



    /** Settles a conflict with what was saved somewhere else. The editor still has to show it. */
    public async takeSaved(rid: Dossier.Rid): Promise<JSONContent> {

        const { dossier } = await this.get(rid)

        this.sdk.setState(state => {
            state.documents[rid].content = dossier.content
            state.documents[rid].revision = dossier.revision
            state.documents[rid].status = 'saved'
        })

        return dossier.content
    }



    /** Settles a conflict with what's in this window, replacing what was saved somewhere else. */
    public async keepDraft(rid: Dossier.Rid): Promise<void> {

        const { dossier } = await this.get(rid)

        this.sdk.setState(state => {
            state.documents[rid].revision = dossier.revision
            state.documents[rid].status = 'edited'
        })

        await this.flush(rid)
    }



    public cleanup(): void {

        for (const timer of this.timers.values())
            clearTimeout(timer)

        this.timers.clear()
        this.saves.clear()
    }



    private async save(rid: Dossier.Rid, document: DossierSDK.Draft): Promise<void> {

        this.sdk.setState(state => {
            state.documents[rid].status = 'saving'
        })

        let status: DossierSDK.Draft['status']

        try {
            const content = Dossier.Document.Schema.parse(document.content)

            const saved = await API.save(api, rid, {
                content,
                revision: document.revision,
            })

            this.sdk.setState(state => {
                state.documents[rid].revision = saved.revision
            })

            status = 'saved'
            void this.sdk.invalidate(this.sdk.query.dossier(rid))
        }
        catch (error) {

            // The page asks which one to keep.
            if (isAxiosError(error) && error.response?.status === 409) {
                this.sdk.setState(state => {
                    state.documents[rid].status = 'conflict'
                })

                return
            }

            status = 'failed'

            this.log.error('save failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save the dossier", {
                id:          `save-${rid}`,
                description: errorMessage(error),
                action: {
                    label:   'Retry',
                    onClick: () => void this.flush(rid),
                },
            })
        }

        if (this.sdk.state.documents[rid]?.content === document.content) {
            this.sdk.setState(state => {
                state.documents[rid].status = status
            })
        }
    }
}
