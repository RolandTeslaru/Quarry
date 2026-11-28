import { openCreateScheduleDialog, openEditScheduleDialog, openTrashScheduleDialog } from './schedule-dialogs'

// By what they're about, as the actions are: ForgeSDK.dialogs.schedule.openCreate().
export function _createForgeDialogs_() {
    return {
        schedule: {
            openCreate: openCreateScheduleDialog,
            openEdit:   openEditScheduleDialog,
            openTrash:  openTrashScheduleDialog,
        },
    }
}

export type _ForgeSDKDialogs = ReturnType<typeof _createForgeDialogs_>
