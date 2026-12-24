import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { App } from '@/AppKit'
import type { DockSDKImpl } from '../sdk'

/** `DockSDK.actions`: pinning apps to the Dock. */
export class DockActions extends ActionGroup<DockSDKImpl> {

    protected readonly log = log.withContext('Dock.Actions')

    public pin(app: App.Definition): void {
        this.sdk.setState(state => {
            state.pinnedApps.push(app.to)
        })
    }

    public unpin(app: App.Definition): void {
        this.sdk.setState(state => {
            state.pinnedApps = state.pinnedApps.filter(route => route !== app.to)
        })
    }
}
