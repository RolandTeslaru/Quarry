import { createContext } from 'react'

// What the right sidebar changes about the experiment.
export interface Settings {
    confirmIn:    'panel' | 'dialog'
    outcome:      'works' | 'fails'
    guardsClicks: boolean
}

export const DEFAULT_SETTINGS: Settings = {
    confirmIn:    'panel',
    outcome:      'works',
    guardsClicks: true,
}

export const SettingsContext = createContext<Settings>(DEFAULT_SETTINGS)

const REQUEST_TIME = 900



// Stands in for the server: takes a moment, then works or doesn't.
export async function sendRequest({ outcome }: Settings): Promise<void> {

    await new Promise(resolve => setTimeout(resolve, REQUEST_TIME))

    if (outcome === 'fails')
        throw new Error('Couldn’t reach the server. Nothing was changed.')
}
