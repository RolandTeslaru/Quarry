import { useNavigate } from '@tanstack/react-router'
import { App } from '@/AppKitNext'

export type View = 'files' | 'recents' | 'trash'



export function ExplorerViews({ view }: { view: View }) {

    const navigate = useNavigate()

    function openView(next: View) {
        void navigate({
            to:     '.',
            search: next === 'files' ? {} : { view: next },
        })
    }

    return (
        <App.LeftNav aria-label='Library Explorer'>
            <App.LeftNav.Item
                icon='folder-close'
                label='Files'
                active={view === 'files'}
                onSelect={() => openView('files')}
            />
            <App.LeftNav.Item
                icon='history'
                label='Recents'
                active={view === 'recents'}
                onSelect={() => openView('recents')}
            />
            <App.LeftNav.Item
                icon='trash'
                label='Trash'
                active={view === 'trash'}
                onSelect={() => openView('trash')}
            />
        </App.LeftNav>
    )
}
