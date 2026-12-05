import { useNavigate } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { useLibraryExplorer } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'

interface Props {
    active: 'files' | 'cloud' | 'trash'
}

/** The explorer's sections, along the left sidebar's edge. Files goes back to the folder last open. */
export function LibraryLeftNav({ active }: Props) {
    const navigate = useNavigate()
    const { cwd } = useLibraryExplorer()

    function openFiles() {
        if (cwd)
            void navigate({ to: '/library/$rid', params: { rid: cwd } })
        else
            void navigate({ to: '/library' })
    }

    return (
        <App.LeftNav>
            <App.LeftNav.Item
                icon='folder-close'
                label='Files'
                active={active === 'files'}
                onSelect={openFiles}
            />
            <App.LeftNav.Item
                icon='cloud'
                label='Cloud — coming soon'
                active={active === 'cloud'}
                disabled
                onSelect={() => void navigate({ to: '/library/cloud' })}
            />
            <App.LeftNav.Item
                icon='trash'
                label='Trash'
                active={active === 'trash'}
                onSelect={() => void navigate({ to: '/library/trash' })}
            />
        </App.LeftNav>
    )
}
