import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { DossierSDKImpl } from '../sdk'

export class ViewActions extends ActionGroup<DossierSDKImpl> {

    protected readonly log = log.withContext('Dossier.Actions.View')



    public setReading(reading: boolean): void {

        this.sdk.runtime.editor!.setEditable(!reading, false)

        this.sdk.setState(state => {
            state.dossier!.view.reading = reading
        })
    }



    public setExporting(exporting: boolean): void {
        this.sdk.setState(state => {
            state.dossier!.view.exporting = exporting
        })
    }



    public toggleOutline(): void {
        this.sdk.setState(state => {
            state.dossier!.view.outline = !state.dossier!.view.outline
        })
    }



    public toggleRibbon(): void {
        this.sdk.setState(state => {
            state.dossier!.view.ribbon = !state.dossier!.view.ribbon
        })
    }
}
