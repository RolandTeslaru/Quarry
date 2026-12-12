import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { DatasetsSDKImpl } from '../sdk'
import { DatasetActions } from './dataset'

/** `DatasetsSDK.actions`: its groups, by what they act on. */
export class DatasetsActions extends ActionGroup<DatasetsSDKImpl> {

    protected readonly log = log.withContext('Datasets.Actions')

    public readonly dataset = new DatasetActions(this.sdk)
}
