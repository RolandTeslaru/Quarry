import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ObjectExplorerSDKImpl } from '../sdk'
import { ExplorationActions } from './exploration'

export class ObjectExplorerActions extends ActionGroup<ObjectExplorerSDKImpl> {

    protected readonly log = log.withContext('ObjectExplorer.Actions')



    public readonly exploration = new ExplorationActions(this.sdk)
}
