import { openCreateConstellationDialog } from './constellation-dialogs'
import { openObjectSelector } from './object-dialogs'

export function _createConstellationDialogs_() {
    return {
        constellation: {
            openCreate: openCreateConstellationDialog,
        },
        object: {
            openSelector: openObjectSelector,
        },
    }
}

export type _ConstellationSDKDialogs = ReturnType<typeof _createConstellationDialogs_>
