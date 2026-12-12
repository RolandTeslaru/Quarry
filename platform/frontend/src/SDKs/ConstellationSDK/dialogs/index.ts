import { openCreateConstellationDialog } from './constellation-dialogs'

export function _createConstellationDialogs_() {
    return {
        constellation: {
            openCreate: openCreateConstellationDialog,
        },
    }
}

export type _ConstellationSDKDialogs = ReturnType<typeof _createConstellationDialogs_>
