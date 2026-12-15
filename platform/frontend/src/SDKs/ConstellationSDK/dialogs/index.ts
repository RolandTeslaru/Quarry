import { openCreateConstellationDialog } from './constellation-dialogs'
import { openAddObjectDialog } from './object-dialogs'

export function _createConstellationDialogs_() {
    return {
        constellation: {
            openCreate: openCreateConstellationDialog,
        },
        object: {
            openAdd: openAddObjectDialog,
        },
    }
}

export type _ConstellationSDKDialogs = ReturnType<typeof _createConstellationDialogs_>
