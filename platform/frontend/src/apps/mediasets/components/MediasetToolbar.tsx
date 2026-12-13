import { getRouteApi } from '@tanstack/react-router'
import type { Catalog } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Input } from '@quarry/standard-ui/foundations/input'
import { App } from '@/AppKit'
import { MediasetViewerSDK } from '@/SDKs/MediasetViewerSDK/sdk'
import { number } from '@/utils/format'
import { VersionPicker } from './VersionPicker'

const route = getRouteApi('/_shell/mediasets/$rid')

interface Props {
    head:  Catalog.Transaction.Sequence
    count: number
}



export function MediasetToolbar({ head, count }: Props) {

    const navigate = route.useNavigate()
    const layout   = MediasetViewerSDK.useStore(state => state.layout)

    const { search = '', version: sequence } = route.useSearch()

    function setSearch(value: string) {
        void navigate({
            search: {
                version: sequence,
                search:  value || undefined,
            },
            replace:     true,
            resetScroll: false,
        })
    }

    function changeVersion(version?: Catalog.Transaction.Sequence) {
        void navigate({
            search: {
                search: search || undefined,
                version,
            },
        })
    }

    return (
        <App.Content.Toolbar className='surface-panel px-3'>
            <VersionPicker head={head} sequence={sequence} onSelect={changeVersion} />

            <span className='type-secondary hidden whitespace-nowrap xl:inline'>
                {number(count)} {count === 1 ? 'item' : 'items'}
            </span>
            <Input
                type='search'
                size='sm'
                placeholder='Search files…'
                aria-label='Search files'
                className='ml-auto min-w-0 max-w-56'
                value={search}
                onChange={event => setSearch(event.target.value)}
            />
            <div className='flex shrink-0 gap-0.5'>
                <Button
                    size='icon-sm'
                    variant='minimal'
                    icon='grid-view'
                    active={layout === 'grid'}
                    aria-pressed={layout === 'grid'}
                    aria-label='Gallery view'
                    onClick={() => MediasetViewerSDK.actions.setLayout('grid')}
                />
                <Button
                    size='icon-sm'
                    variant='minimal'
                    icon='th-list'
                    active={layout === 'list'}
                    aria-pressed={layout === 'list'}
                    aria-label='List view'
                    onClick={() => MediasetViewerSDK.actions.setLayout('list')}
                />
            </div>
        </App.Content.Toolbar>
    )
}
