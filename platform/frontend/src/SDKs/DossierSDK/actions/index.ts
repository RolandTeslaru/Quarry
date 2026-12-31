import { Editor, type JSONContent } from '@tiptap/core'
import { isAxiosError } from 'axios'
import { Dossier, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { DossierSDK, DossierSDKImpl } from '../sdk'
import { extensions, pageStyles } from '../ui/content'
import { ViewActions } from './view'

import API = Dossier.API

const AUTOSAVE_DELAY_MS = 1_000

export class DossierActions extends ActionGroup<DossierSDKImpl> {

    protected readonly log = log.withContext('Dossier.Actions')



    public readonly view = new ViewActions(this.sdk)



    private timer: ReturnType<typeof setTimeout> | undefined



    private saving: Promise<void> | null = null



    public list(request: API.List.Request): Promise<API.List.Response> {
        return API.list(api, request)
    }



    public get(rid: Dossier.Rid): Promise<API.Get.Response> {
        return API.get(api, rid)
    }



    public async open(
        rid:         Dossier.Rid,
        application: Platform.Application.Id,
        abortSignal: AbortSignal,
    ): Promise<API.Open.Response> {

        await this.flush()

        const data = await API.open(api, rid, { application })

        const audit = SDK.get<AuditSDKImpl>('Audit')

        void audit.invalidate(audit.query.recents(application))

        // The one it replaces could still be typed in while this one loaded.
        while (this.sdk.state.dossier?.status === 'edited' || this.sdk.state.dossier?.status === 'saving')
            await this.flush()

        // Aborted when the user went elsewhere meanwhile: another dossier may be the open one.
        if (abortSignal.aborted)
            return data

        const dossier: DossierSDK.OpenDossier = {
            rid,
            content:  data.dossier.content,
            revision: data.dossier.revision,
            canWrite: data.canWrite,
            status:   'saved',
            view: {
                reading:   !data.canWrite,
                outline:   false,
                ribbon:    true,
                exporting: false,
            },
        }

        const previous = this.sdk.state.dossier

        // Reopened with text that never got saved: that text stays.
        if (
            previous?.rid === rid &&
            data.canWrite &&
            (previous.status === 'failed' || previous.status === 'conflict')
        ) {
            dossier.content  = previous.content
            dossier.revision = previous.revision
            dossier.status   = previous.status
        }

        // Destroyed first: the last editor to go takes the stylesheet they share with it.
        this.sdk.runtime.editor?.destroy()

        this.sdk.runtime.editor = new Editor({
            extensions,
            content:     dossier.content,
            editable:    dossier.canWrite,
            editorProps: {
                attributes: {
                    class:            pageStyles,
                    role:             'textbox',
                    'aria-label':     'Dossier content',
                    'aria-multiline': 'true',
                },
            },
            onUpdate: ({ editor }) => this.edit(editor.getJSON()),
        })

        this.sdk.setState({ dossier })

        return data
    }



    public async create(request: API.Create.Request): Promise<Dossier> {

        try {
            const { dossier } = await API.create(api, request)

            const library = SDK.get<LibrarySDKImpl>('Library')

            await Promise.all([
                library.invalidate(library.query.resource.listChildren(request.parentRid)),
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



    public edit(content: JSONContent): void {

        this.sdk.setState(state => {
            state.dossier!.content = content

            if (state.dossier!.status !== 'conflict')
                state.dossier!.status = 'edited'
        })

        clearTimeout(this.timer)

        this.timer = setTimeout(() => void this.flush(), AUTOSAVE_DELAY_MS)
    }



    public async flush(): Promise<void> {

        clearTimeout(this.timer)

        // Each write replaces the whole document. Finish the previous one before taking the next snapshot.
        while (this.saving)
            await this.saving

        const { dossier } = this.sdk.state

        if (!dossier || dossier.status === 'saved' || dossier.status === 'conflict')
            return

        this.saving = this.save(dossier).finally(() => {
            this.saving = null
        })

        await this.saving
    }



    /** Settles a conflict with what was saved somewhere else. */
    public async takeSaved(): Promise<void> {

        const { rid } = this.sdk.state.dossier!

        const { dossier: saved } = await this.get(rid)

        // Another one was opened meanwhile.
        if (this.sdk.state.dossier?.rid !== rid)
            return

        this.sdk.setState(state => {
            state.dossier!.content = saved.content
            state.dossier!.revision = saved.revision
            state.dossier!.status = 'saved'
        })

        // An edit like any other to the editor, so Undo brings back what was here.
        this.sdk.runtime.editor!.commands.setContent(saved.content, { emitUpdate: false })
    }



    /** Settles a conflict with what's in this window, replacing what was saved somewhere else. */
    public async keepDraft(): Promise<void> {

        const { rid } = this.sdk.state.dossier!

        const { dossier: saved } = await this.get(rid)

        this.update(rid, dossier => {
            dossier.revision = saved.revision
            dossier.status = 'edited'
        })

        await this.flush()
    }



    public cleanup(): void {
        clearTimeout(this.timer)
    }



    // The dossier as it was when the save began: by the end, it can have changed or another can be open.
    private async save(unsaved: DossierSDK.OpenDossier): Promise<void> {

        const { rid, content, revision } = unsaved

        this.update(rid, dossier => {
            dossier.status = 'saving'
        })

        let status: DossierSDK.OpenDossier['status']

        try {
            const saved = await API.save(api, rid, {
                content: Dossier.Document.Schema.parse(content),
                revision,
            })

            this.update(rid, dossier => {
                dossier.revision = saved.revision
            })

            status = 'saved'
            void this.sdk.invalidate(this.sdk.query.get(rid))
        }
        catch (error) {

            // The page asks which one to keep.
            if (isAxiosError(error) && error.response?.status === 409) {
                this.update(rid, dossier => {
                    dossier.status = 'conflict'
                })

                return
            }

            status = 'failed'

            const retry = () => {
                const isOpen = this.sdk.state.dossier?.rid === rid

                // Once another one has replaced it, this is the only copy of what wasn't saved.
                return isOpen ? this.flush() : this.save(unsaved)
            }

            this.log.error('save failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save the dossier", {
                id:          `save-${rid}`,
                description: errorMessage(error),
                action: {
                    label:   'Retry',
                    onClick: () => void retry(),
                },
            })
        }

        if (this.sdk.state.dossier?.content === content) {
            this.update(rid, dossier => {
                dossier.status = status
            })
        }
    }



    // What a request for one dossier brings back never lands in another opened while it was on its way.
    private update(rid: Dossier.Rid, recipe: (dossier: DossierSDK.OpenDossier) => void): void {
        this.sdk.setState(state => {
            if (state.dossier?.rid === rid)
                recipe(state.dossier)
        })
    }
}
