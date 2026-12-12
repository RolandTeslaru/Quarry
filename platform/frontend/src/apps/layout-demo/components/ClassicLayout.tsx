import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Foundations } from '@quarry/shared/domain'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import type { IconName } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { layoutDemoApp } from '../definition'

interface Panel {
    label: string
    icon:  IconName
}

const PANELS = {
    outline: {
        label: 'Outline',
        icon:  'list',
    },
    search: {
        label: 'Search',
        icon:  'search',
    },
    history: {
        label: 'History',
        icon:  'history',
    },
} satisfies Record<string, Panel>

const ROWS = Array.from({ length: 60 }, (_, index) => `Row ${index + 1}`)



export function ClassicLayout() {

    const [panel, setPanel]         = useState<keyof typeof PANELS>('outline')
    const [rightOpen, setRightOpen] = useState(true)
    const [selected, setSelected]   = useState(ROWS[0])

    const current = PANELS[panel]

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={layoutDemoApp.glyph} />
                    <App.Nav.Rows>
                        <App.Nav.Breadcrumbs>
                            <Breadcrumb.Item>Test apps</Breadcrumb.Item>
                            <Breadcrumb.Separator />
                            <Breadcrumb.Item>
                                <App.Nav.Title>Layout demo</App.Nav.Title>
                            </Breadcrumb.Item>
                        </App.Nav.Breadcrumbs>

                        <App.Nav.Menubar>
                            <Menubar.Menu>
                                <Menubar.Trigger>File</Menubar.Trigger>
                                <Menubar.Content>
                                    <Menubar.Item disabled>New…</Menubar.Item>
                                    <Menubar.Item disabled>Save</Menubar.Item>
                                </Menubar.Content>
                            </Menubar.Menu>
                            <Menubar.Menu>
                                <Menubar.Trigger>View</Menubar.Trigger>
                                <Menubar.Content>
                                    <Menubar.Item onSelect={() => setRightOpen(open => !open)}>
                                        {rightOpen ? 'Hide' : 'Show'} details panel
                                    </Menubar.Item>
                                </Menubar.Content>
                            </Menubar.Menu>
                        </App.Nav.Menubar>
                    </App.Nav.Rows>
                </App.Nav.Start>

                <App.Nav.End>
                    <Button asChild variant='minimal'>
                        <Link to='/layout-demo'>New layout demo</Link>
                    </Button>
                    <Button icon='share' disabled>Share</Button>
                    <Button
                        variant='minimal'
                        icon='panel-stats'
                        aria-label={rightOpen ? 'Hide details panel' : 'Show details panel'}
                        aria-pressed={rightOpen}
                        onClick={() => setRightOpen(open => !open)}
                    />
                </App.Nav.End>
            </App.Nav>

            <App.LeftSidebar className='flex-row overflow-hidden'>
                <App.LeftNav>
                    {Foundations.getKeys(PANELS).map(id => (
                        <App.LeftNav.Item
                            key={id}
                            icon={PANELS[id].icon}
                            label={PANELS[id].label}
                            active={panel === id}
                            onSelect={() => setPanel(id)}
                        />
                    ))}
                </App.LeftNav>

                <div className='flex w-64 min-w-0 flex-col overflow-y-auto'>
                    <div className='border-b border-border px-4 py-3'>
                        <h2 className='text-sm font-semibold'>{current.label}</h2>
                        <p className='text-xs text-muted-foreground'>Chosen in the left nav.</p>
                    </div>
                    <p className='p-4 text-sm text-muted-foreground'>
                        Placeholder for the {current.label.toLowerCase()} panel.
                    </p>
                </div>
            </App.LeftSidebar>

            <App.Content>
                <App.Content.Toolbar>
                    <span className='text-sm font-medium'>Content</span>
                    <span className='text-xs text-muted-foreground'>{ROWS.length} rows · scrolls on its own</span>
                </App.Content.Toolbar>

                <ul className='flex flex-col p-4'>
                    {ROWS.map(row => (
                        <li key={row}>
                            <Button
                                variant='minimal'
                                className='w-full justify-start aria-pressed:bg-muted'
                                aria-pressed={row === selected}
                                onClick={() => setSelected(row)}
                            >
                                {row}
                            </Button>
                        </li>
                    ))}
                </ul>
            </App.Content>

            {rightOpen && (
                <App.RightSidebar>
                    <div className='border-b border-border px-4 py-3'>
                        <h2 className='text-sm font-semibold'>Details</h2>
                        <p className='text-xs text-muted-foreground'>The selection, toggled from the nav.</p>
                    </div>
                    <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 p-4 text-sm'>
                        <dt className='text-muted-foreground'>Selected</dt>
                        <dd>{selected}</dd>
                        <dt className='text-muted-foreground'>Panel</dt>
                        <dd>{current.label}</dd>
                    </dl>
                </App.RightSidebar>
            )}
        </App.Overlay>
    )
}
