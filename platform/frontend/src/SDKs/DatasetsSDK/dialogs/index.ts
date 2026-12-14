import { openCreateDatasetFromFileDialog, openUploadToDatasetDialog } from './dataset-dialogs'
import { openApplySchemaDialog, openEditSchemaDialog } from './schema-dialogs'

// By what they're about, as the actions are: DatasetsSDK.dialogs.dataset.openEditSchema().
export function _createDatasetsDialogs_() {
    return {
        dataset: {
            openCreateFromFile: openCreateDatasetFromFileDialog,
            openUpload:         openUploadToDatasetDialog,
            openApplySchema:    openApplySchemaDialog,
            openEditSchema:     openEditSchemaDialog,
        },
    }
}

export type _DatasetsSDKDialogs = ReturnType<typeof _createDatasetsDialogs_>
