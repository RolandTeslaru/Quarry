import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ArchitectureSDKImpl } from '../sdk'
import { SchemaMapActions } from './schema-map'

/** `ArchitectureSDK.actions`: its groups, by what they act on. */
export class ArchitectureActions extends ActionGroup<ArchitectureSDKImpl> {

    protected readonly log = log.withContext('Architecture.Actions')

    public readonly schemaMap = new SchemaMapActions(this.sdk)
}
