import { Architecture } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api } from '@/SDKs/api'
import type { ArchitectureSDKImpl } from '../sdk'
import { SPACING_STEPS, type SchemaMapLayout } from '../ui/SchemaMap/layouts'

/** `ArchitectureSDK.actions.schemaMap`: reading the map, and how the canvas shows it. */
export class SchemaMapActions extends ActionGroup<ArchitectureSDKImpl> {

    protected readonly log = log.withContext('Architecture.Actions.SchemaMap')

    public get(): Promise<Architecture.API.SchemaMap.Get.Response> {
        return Architecture.API.SchemaMap.get(api)
    }

    public setLayout(layout: SchemaMapLayout): void {
        this.sdk.setState(state => {
            state.layout = layout
        })
    }

    /** One step looser (`1`) or tighter (`-1`) in `SPACING_STEPS`. The toolbar stops at either end. */
    public stepSpacing(step: 1 | -1): void {
        this.sdk.setState(state => {
            const index = SPACING_STEPS.indexOf(state.spacing) + step

            state.spacing = SPACING_STEPS[index]
        })
    }

    public toggleMoving(): void {
        this.sdk.setState(state => {
            state.isMoving = !state.isMoving
        })
    }

    public toggleSchema(schema: string): void {
        this.sdk.setState(state => {
            if (state.hiddenSchemas.has(schema))
                state.hiddenSchemas.delete(schema)
            else
                state.hiddenSchemas.add(schema)
        })
    }

    public toggleKind(kind: Architecture.SchemaMap.Reference.Kind): void {
        this.sdk.setState(state => {
            if (state.hiddenKinds.has(kind))
                state.hiddenKinds.delete(kind)
            else
                state.hiddenKinds.add(kind)
        })
    }

    public focus(table: Architecture.SchemaMap.TableName | null): void {
        this.sdk.setState(state => {
            state.focusedTable = table
        })
    }
}
