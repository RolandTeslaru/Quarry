import { openCreateMediasetDialog } from './create'
import { openUploadDialog } from './upload'
import { openPreviewDialog } from './preview'
import { openItemSelectorDialog } from './item-selector'



export function _createMediasetsDialogs_() {
    return {
        mediaset: {
            openCreate: openCreateMediasetDialog,
            openUpload: openUploadDialog,
        },
        item: {
            openPreview:  openPreviewDialog,
            openSelector: openItemSelectorDialog,
        },
    }
}

export type _MediasetsSDKDialogs = ReturnType<typeof _createMediasetsDialogs_>
