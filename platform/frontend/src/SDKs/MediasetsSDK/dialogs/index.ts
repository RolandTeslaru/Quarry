import { openCreateMediasetDialog } from './create'
import { openUploadDialog } from './upload'
import { openPreviewDialog } from './preview'



export function _createMediasetsDialogs_() {
    return {
        mediaset: {
            openCreate: openCreateMediasetDialog,
            openUpload: openUploadDialog,
        },
        item: {
            openPreview: openPreviewDialog,
        },
    }
}

export type _MediasetsSDKDialogs = ReturnType<typeof _createMediasetsDialogs_>
