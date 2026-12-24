import type { App } from '@/AppKit'

/** Credentials for sources. */
export const keychainApp: App.Definition = {
    id:          'keychain',
    label:       'Keychain',
    description: 'An encrypted store for the credentials that connect data sources to external systems.',
    glyph: {
        illustration: 'keychainFlat',
        tile:         'bg-neutral-500/15',
    },
    to:          '/keychain',
    group:       'Workspace',
    home: {
        tint: '--color-neutral-500',
    },
    opens: {
        credential: () => ({ to: '/keychain' }),
    },
}
