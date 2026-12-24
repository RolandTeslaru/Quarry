import type { App } from '@/AppKit'

/** Code Workspaces: Python transforms, written in VS Code in the browser and previewed on samples. */
export const codeWorkspacesApp: App.Definition = {
    id:          'code-workspaces',
    label:       'Code Workspaces',
    description: 'Git-backed development environments for Python transforms that produce datasets.',
    // The brick, flat — launchpad, sidebar, header. The home page shows it isometric.
    glyph: {
        illustration: 'codeWorkspaceFlat',
        tile:         'bg-violet-500/15',
    },
    to:          '/code-workspaces',
    group:       'Transform',
    home: {
        tint: '--color-violet-600',
    },
    opens: {
        workspace: rid => ({ to: '/code-workspaces/$rid', params: { rid } }),
    },
    creates: {
        workspace: {
            label: 'Code workspace',
            open:  async parentRid => {
                const { CodeWorkspaceSDK } = await import('@/SDKs/CodeWorkspaceSDK/sdk')

                CodeWorkspaceSDK.dialogs.workspace.openCreate({ parentRid })
            },
        },
    },
}
