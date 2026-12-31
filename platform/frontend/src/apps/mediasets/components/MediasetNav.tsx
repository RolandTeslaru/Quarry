import type { Mediaset } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { MediasetViewerSDK } from '@/SDKs/MediasetViewerSDK/sdk'

interface Props {
    mediaset:   Mediaset
    refreshing: boolean
    canUpload:  boolean
}



export function MediasetNav({ mediaset, refreshing, canUpload }: Props) {

    const app       = App.useApp()
    const aboutOpen = MediasetViewerSDK.useStore(state => state.aboutOpen)

    function toggleAbout() {
        MediasetViewerSDK.actions.toggleAbout()
    }

    function refresh() {
        void MediasetsSDK.invalidate(MediasetsSDK.query.mediaset.get(mediaset.rid))
    }

    function upload() {
        MediasetsSDK.dialogs.mediaset.openUpload({ mediaset })
    }

    return (
        <App.Nav>
            <App.Nav.Start>
                <App.Nav.Icon glyph={app.glyph} />
                <App.Nav.Rows>
                    <ResourceBreadcrumbs rid={mediaset.rid} />
                    <App.Nav.Menubar>
                        <Menubar.Menu>
                            <Menubar.Trigger>File</Menubar.Trigger>
                            <Menubar.Content>
                                <Menubar.Item disabled={!canUpload} onSelect={upload}>
                                    <Icon name='upload' />
                                    Upload media…
                                </Menubar.Item>
                                <Menubar.Item onSelect={refresh}>
                                    <Icon name='refresh' />
                                    Refresh
                                </Menubar.Item>
                            </Menubar.Content>
                        </Menubar.Menu>
                        <Menubar.Menu>
                            <Menubar.Trigger>View</Menubar.Trigger>
                            <Menubar.Content>
                                <Menubar.Item onSelect={() => MediasetViewerSDK.actions.setLayout('grid')}>
                                    <Icon name='grid-view' />
                                    Gallery
                                </Menubar.Item>
                                <Menubar.Item onSelect={() => MediasetViewerSDK.actions.setLayout('list')}>
                                    <Icon name='th-list' />
                                    List
                                </Menubar.Item>
                                <Menubar.Separator />
                                <Menubar.Item onSelect={toggleAbout}>
                                    <Icon name='panel-stats' />
                                    {aboutOpen ? 'Hide' : 'Show'} mediaset details
                                </Menubar.Item>
                            </Menubar.Content>
                        </Menubar.Menu>
                    </App.Nav.Menubar>
                </App.Nav.Rows>
            </App.Nav.Start>

            <App.Nav.End>
                <Button
                    variant='minimal'
                    icon='panel-stats'
                    aria-label='Mediaset details'
                    aria-pressed={aboutOpen}
                    onClick={toggleAbout}
                />
                <Button
                    variant='minimal'
                    icon='refresh'
                    aria-label='Refresh mediaset'
                    loading={refreshing}
                    onClick={refresh}
                />
                <Button icon='upload' intent='primary' disabled={!canUpload} onClick={upload}>
                    Upload
                </Button>
            </App.Nav.End>
        </App.Nav>
    )
}
