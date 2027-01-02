import { openCreateScheduleDialog, openEditScheduleDialog } from './schedule-dialogs'

// By what they're about, as the actions are: ForgeSDK.dialogs.schedule.openCreate().
export function _createForgeDialogs_() {
    return {
        schedule: {
            openCreate: openCreateScheduleDialog,
            openEdit:   openEditScheduleDialog,
        },
    }
}

export type _ForgeSDKDialogs = ReturnType<typeof _createForgeDialogs_>
