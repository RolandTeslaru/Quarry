import { Link } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { App } from '@/AppKit'
import { EXPERIMENTS } from '../constants'
import { uiPlaygroundApp } from '../definition'

interface Props {
    experiment: string
}



export function PlaygroundApp({ experiment }: Props) {

    const { Component } = EXPERIMENTS[experiment]

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={uiPlaygroundApp.glyph} />
                    <App.Nav.Rows>
                        <App.Nav.Title>{uiPlaygroundApp.label}</App.Nav.Title>
                    </App.Nav.Rows>
                </App.Nav.Start>
            </App.Nav>

            <App.LeftSidebar className='w-60'>
                <h2 className='px-4 pt-4 pb-2 type-column-header'>Experiments</h2>

                <nav aria-label='Experiments' className='flex flex-col'>
                    {Object.entries(EXPERIMENTS).map(([id, { label, icon }]) => (
                        <Button key={id} asChild variant='minimal'
                            className='w-full justify-start rounded-none px-4 font-normal aria-[current=true]:bg-accent'
                            icon={icon}
                        >
                            <Link to='/ui-playground' search={{ experiment: id }} aria-current={id === experiment}>{label}</Link>
                        </Button>
                    ))}
                </nav>
            </App.LeftSidebar>

            <Component key={experiment} />
        </App.Overlay>
    )
}
