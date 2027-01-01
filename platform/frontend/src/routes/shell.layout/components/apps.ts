import type { ToOptions } from '@tanstack/react-router'
import type { Library } from '@quarry/shared/domain'
import type { App } from '@/AppKit'
import { architectureApp } from '@/apps/architecture/definition'
import { codeWorkspacesApp } from '@/apps/code-workspaces/definition'
import { constellationApp } from '@/apps/constellation/definition'
import { dataConnectionApp } from '@/apps/data-connection/definition'
import { datasetsApp } from '@/apps/datasets/definition'
import { directoryApp } from '@/apps/directory/definition'
import { dossierApp } from '@/apps/dossier/definition'
import { forgeApp } from '@/apps/forge/definition'
import { keychainApp } from '@/apps/keychain/definition'
import { layoutDemoApp } from '@/apps/layout-demo/definition'
import { libraryApp } from '@/apps/library/definition'
import { libraryNextApp } from '@/apps/library-next/definition'
import { lineageExplorerApp } from '@/apps/lineage-explorer/definition'
import { mediasetsApp } from '@/apps/mediasets/definition'
import { minimalDemoApp } from '@/apps/minimal-demo/definition'
import { objectExplorerApp } from '@/apps/object-explorer/definition'
import { ontologyStudioApp } from '@/apps/ontology-studio/definition'
import { uiPlaygroundApp } from '@/apps/ui-playground/definition'

/**
 * Every app in the workspace, from each app's own definition. The router mounts
 * apps by URL; this list tells the shell they exist. Definitions import no app
 * code, so the registry stays in the main bundle without pulling apps in.
 */
export const APPS: App.Definition[] = [
    libraryApp,
    dataConnectionApp,
    datasetsApp,
    mediasetsApp,
    codeWorkspacesApp,
    forgeApp,
    lineageExplorerApp,
    ontologyStudioApp,
    objectExplorerApp,
    constellationApp,
    dossierApp,
    keychainApp,
    directoryApp,
    architectureApp,
    libraryNextApp,
    uiPlaygroundApp,
    // Test apps for the shell and AppKit; no backend.
    layoutDemoApp,
    minimalDemoApp,
]

/** The app each resource type opens in — the first that declares it in `opens`. */
export const APP_FOR_TYPE: Partial<Record<Library.Resource.Type, App.Definition>> = Object.fromEntries(
    [...APPS].reverse().flatMap(app => Object.keys(app.opens).map(type => [type, app])),
)

/** What each resource type is called, in the singular. */
export const RESOURCE_TYPE_LABELS: Record<Library.Resource.Type, string> = {
    'project':             'Project',
    'folder':              'Folder',
    'dataset':             'Dataset',
    'mediaset':            'Mediaset',
    'source':              'Source',
    'credential':          'Credential',
    'workspace':           'Code workspace',
    'lineage-exploration': 'Lineage exploration',
    'object-exploration':  'Object exploration',
    'constellation':       'Constellation',
    'dossier':             'Dossier',
    'object-type':         'Object type',
    'link-type':           'Link type',
    'action-type':         'Action type',
    'schedule':            'Schedule',
}

type Tint = `--color-${string}`

// For a type no app opens.
const FALLBACK_TINT: Tint = '--color-neutral-400'

/** The accent of the app that opens a resource type: what colours it wherever types are told apart by colour. */
export function resourceTint(type: Library.Resource.Type): Tint {
    return APP_FOR_TYPE[type]?.home?.tint ?? FALLBACK_TINT
}

/** Each resource type's own mark, where an app gives one in `typeGlyphs`. */
const TYPE_GLYPHS: Partial<Record<Library.Resource.Type, App.Glyph>> = {}

for (const app of APPS)
    Object.assign(TYPE_GLYPHS, app.typeGlyphs)

/** A resource type's mark: its own, if an app gives one; else the glyph of the app that opens it, if one does. */
export function resourceGlyph(type: Library.Resource.Type): App.Glyph | undefined {
    return TYPE_GLYPHS[type] ?? APP_FOR_TYPE[type]?.glyph
}

/** The dialog a resource type opens in, if an app opens it in one (`opensDialog`) rather than at a route. */
export function resourceDialog(type: Library.Resource.Type): ((rid: Library.Resource.Rid) => Promise<void>) | undefined {
    for (const app of APPS) {
        const open = app.opensDialog?.[type]

        if (open)
            return open
    }

    return undefined
}

/** Where a resource opens: its owning app's route, else the Library Explorer's (which redirects to the owner). */
export function resourceRoute(type: Library.Resource.Type, rid: Library.Resource.Rid): ToOptions {
    return APP_FOR_TYPE[type]?.opens[type]?.(rid) ?? { to: '/library/$rid', params: { rid } }
}
