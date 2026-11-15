import type { App } from '@/AppKit'

/** Credentials for sources. */
export const keychainApp: App.Definition = {
    id:           'keychain',
    label:        'Keychain',
    description:  'Logins to external systems, encrypted at rest. Sources use them; only editors can see their values.',
    glyph: {
        illustration: 'keychain',
        tile:         'bg-slate-500/15',
        share:        0.9,
    },
    to:           '/keychain',
    inNavigation: false,
    home: {
        tint: '--color-slate-500',
        wave: { speed: 0.02, frequency: 1.1, amplitude: 0.18 },
    },
    opens: {
        credential: () => ({ to: '/keychain' }),
    },
}
