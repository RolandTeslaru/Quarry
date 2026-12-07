import { openCreateDatasetFromFileDialog, openUploadToDatasetDialog } from './dataset-dialogs'
import { openApplySchemaDialog, openEditSchemaDialog } from './schema-dialogs'

// By what they're about, as the actions are: CatalogSDK.dialogs.dataset.openEditSchema().
export function _createCatalogDialogs_() {
    return {
        dataset: {
            openCreateFromFile: openCreateDatasetFromFileDialog,
            openUpload:         openUploadToDatasetDialog,
            openApplySchema:    openApplySchemaDialog,
            openEditSchema:     openEditSchemaDialog,
        },
    }
}

export type _CatalogSDKDialogs = ReturnType<typeof _createCatalogDialogs_>
