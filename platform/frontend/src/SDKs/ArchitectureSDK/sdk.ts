import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import type { Architecture } from '@quarry/shared/domain'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { BaseSDK } from '../core/BaseSDK'
import { ArchitectureActions } from './actions'
import type { SchemaMapLayout } from './ui/SchemaMap/layouts'
import { readSpacing, type Spacing } from './ui/SchemaMap/spacing'

/**
 * Architecture, as the frontend sees it. The schema map is read-only and one screen's, so it stays in the query
 * cache; the store holds only how the canvas shows it.
 */
@SDK('Architecture')
export class ArchitectureSDKImpl extends BaseSDK<ArchitectureSDK.State> {

    public readonly useStore: BaseSDK.Store<ArchitectureSDK.State> = createWithEqualityFn(
        immer<ArchitectureSDK.State>(() => ({
            layout:        'left-to-right',
            spacing:       readSpacing(),
            isMoving:      true,
            hiddenSchemas: new Set(),
            hiddenKinds:   new Set(),
            focusedTable:  null,
        })),
        shallow,
    )

    public readonly actions: ArchitectureSDK.Actions = new ArchitectureActions(this)

    public override readonly query = {
        schemaMap: {
            /** Read from the database's catalog on each visit: it changes only with a migration. */
            get: {
                queryKey: ['architecture', 'schemaMap'] as const,
                queryFn: () => this.actions.schemaMap.get(),
                staleTime: 0,
            },
        },
    }

    public override cleanup(): void {
        this.setState({
            layout:        'left-to-right',
            spacing:       readSpacing(),
            isMoving:      true,
            hiddenSchemas: new Set(),
            hiddenKinds:   new Set(),
            focusedTable:  null,
        })
    }
}

export const ArchitectureSDK = SDK.get<ArchitectureSDKImpl>('Architecture')

export namespace ArchitectureSDK {

    export type State = {
        layout:        SchemaMapLayout
        /** How far apart the layout puts tables, per axis: multiples of its gaps, each one of `SPACING_STEPS`. */
        spacing:       Spacing
        /** Dots run along the lines, showing which way each reference points. */
        isMoving:      boolean
        hiddenSchemas: Set<string>
        hiddenKinds:   Set<Architecture.SchemaMap.Reference.Kind>
        /** The table whose references stand out; the rest fade. */
        focusedTable:  Architecture.SchemaMap.TableName | null
    }

    export type Actions = ArchitectureActions
}
