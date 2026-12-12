import { Fragment } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Icon } from '@quarry/standard-ui/icons'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { App } from '@/AppKitNext'
import { ResourceIcon } from '@/components/ResourceIcon'
import { getResource, icons, objectType, views, workspace, type View } from './samples'

interface Props {
    view:          View
    details:       boolean
    toggleDetails: () => void
}



export function DemoNavigation({ view, details, toggleDetails }: Props) {

    const navigate = useNavigate()
    const resource = getResource(view)
    const path     = [...resource.path, resource.name].join(' / ')

    function openView(view: View | 'classic') {
        void navigate({
            to:     '/layout-demo',
            search: { view },
        })
    }

    async function copyPath() {
        try {
            await navigator.clipboard.writeText(path)

            NotificationSDK.toast.success('Path copied')
        } catch {
            NotificationSDK.toast.error("Couldn't copy the path")
        }
    }

    const menus = (
        <>
            <Menubar.Menu>
                <Menubar.Trigger>File</Menubar.Trigger>
                <Menubar.Content>
                    <Menubar.Item onSelect={() => void navigate({ to: '/library-next' })}>
                        <Icon name='folder-open' />
                        Library Explorer
                    </Menubar.Item>
                    <Menubar.Item onSelect={() => openView('classic')}>
                        <Icon name='page-layout' />
                        Original layout demo
                    </Menubar.Item>
                </Menubar.Content>
            </Menubar.Menu>

            <Menubar.Menu>
                <Menubar.Trigger>Edit</Menubar.Trigger>
                <Menubar.Content>
                    <Menubar.Item onSelect={copyPath}>
                        <Icon name='duplicate' />
                        Copy resource path
                    </Menubar.Item>
                </Menubar.Content>
            </Menubar.Menu>

            <Menubar.Menu>
                <Menubar.Trigger>View</Menubar.Trigger>
                <Menubar.Content>
                    {resource.views.map(id => (
                        <Menubar.Item key={id} onSelect={() => openView(id)}>
                            <Icon name={icons[id]} />
                            {views[id].label}
                        </Menubar.Item>
                    ))}
                    <Menubar.Separator />
                    <Menubar.CheckboxItem checked={details} onCheckedChange={toggleDetails}>
                        Details panel
                    </Menubar.CheckboxItem>
                </Menubar.Content>
            </Menubar.Menu>
        </>
    )

    const panelToggle = (
        <Button
            variant='minimal'
            size='icon-xs'
            icon='panel-stats'
            aria-label='Details panel'
            aria-pressed={details}
            onClick={toggleDetails}
        />
    )

    return (
        <>
            <App.TitleBar menus={menus} actions={panelToggle}>
                <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                        <Button
                            variant='minimal'
                            size='xs'
                            endIcon='chevron-down'
                            title='Switch sample resource'
                            className='min-w-0 gap-1.5 text-sm font-semibold'
                        >
                            <ResourceIcon type={resource.type} />
                            <span className='truncate'>{resource.name}</span>
                        </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content align='center'>
                        <DropdownMenu.Label>Sample resources</DropdownMenu.Label>
                        {[workspace, objectType].map(item => (
                            <DropdownMenu.Item key={item.type} onSelect={() => openView(item.views[0])}>
                                <ResourceIcon type={item.type} />
                                {item.name}
                            </DropdownMenu.Item>
                        ))}
                    </DropdownMenu.Content>
                </DropdownMenu.Root>
            </App.TitleBar>

            <App.ViewBar
                key={resource.type}
                value={view}
                label={resource.name}
                actions={view === 'code' && (
                    <Button size='xs' variant='outlined' icon='play' active={details} onClick={toggleDetails}>
                        Preview
                    </Button>
                )}
            >
                {resource.views.map(id => (
                    <Tabs.Trigger key={id} value={id} asChild>
                        <Link to='/layout-demo' search={{ view: id }}>
                            <Icon name={icons[id]} size={14} />
                            {views[id].label}
                            {id === 'checks' && <Icon name='tick' size={14} className='text-emerald-500' />}
                        </Link>
                    </Tabs.Trigger>
                ))}
            </App.ViewBar>

            <App.StatusBar actions={<span className='hidden sm:inline'>Layout demo · Sample data</span>}>
                <Breadcrumb.Root title={path}>
                    <Breadcrumb.List className='flex-nowrap text-xs font-normal'>
                        {resource.path.map((part, index) => (
                            <Fragment key={part}>
                                <Breadcrumb.Item>
                                    {index === 1 && <ResourceIcon type='project' />}
                                    {index > 1 && <ResourceIcon type='folder' />}
                                    {part}
                                </Breadcrumb.Item>
                                <Breadcrumb.Separator />
                            </Fragment>
                        ))}
                        <Breadcrumb.Item>
                            <ResourceIcon type={resource.type} />
                            <Breadcrumb.Page>{resource.name}</Breadcrumb.Page>
                        </Breadcrumb.Item>
                    </Breadcrumb.List>
                </Breadcrumb.Root>
            </App.StatusBar>
        </>
    )
}
