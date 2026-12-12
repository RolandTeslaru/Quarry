import type { PropsWithChildren, ReactNode } from 'react'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { App } from '@/AppKit'



export function Overlay({ children }: PropsWithChildren) {
    return (
        <App.SafeArea
            className='grid h-full grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[auto_auto_minmax(0,1fr)_auto]
                [grid-template-areas:"nav_nav_nav"_"views_views_views"_"left_content_right"_"status_status_status"]'
        >
            {children}
        </App.SafeArea>
    )
}



interface BarProps {
    children: ReactNode
    actions?: ReactNode
}



interface TitleBarProps extends BarProps {
    menus: ReactNode
}



export function TitleBar({ menus, children, actions }: TitleBarProps) {
    return (
        <header
            className='surface-content grid h-7.5 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-1.5
                [grid-area:nav] @container'
        >
            <Menubar.Root className='min-w-0 max-w-full gap-0 [&_[data-slot=menubar-trigger]]:px-1.5'>
                {menus}
            </Menubar.Root>

            <div className='flex min-w-0 max-w-[38cqw] items-center justify-center gap-1.5'>
                {children}
            </div>

            <div className='flex items-center justify-end gap-1'>
                {actions}
            </div>
        </header>
    )
}



interface ViewBarProps extends BarProps {
    value: string
    label: string
}



export function ViewBar({ value, label, children, actions }: ViewBarProps) {
    return (
        <div className='surface-panel flex h-9 min-w-0 items-center gap-3 border-b px-3 [grid-area:views] @container'>
            <Tabs.Root value={value} activationMode='manual' className='h-full min-w-0 overflow-x-auto'>
                <Tabs.List
                    variant='underline'
                    aria-label={label}
                    className='h-full w-max gap-5 [&_[role=tab]]:h-full [&_[role=tab]]:gap-1.5 [&_[role=tab]]:py-0'
                >
                    {children}
                </Tabs.List>
            </Tabs.Root>

            <div className='ml-auto flex min-w-0 items-center gap-2'>
                {actions}
            </div>
        </div>
    )
}



export function StatusBar({ children, actions }: BarProps) {
    return (
        <footer className='surface-panel type-secondary flex h-7 min-w-0 items-center gap-3 border-t px-3 [grid-area:status]'>
            <div className='min-w-0 overflow-x-auto whitespace-nowrap'>
                {children}
            </div>

            <div className='ml-auto flex shrink-0 items-center gap-2'>
                {actions}
            </div>
        </footer>
    )
}
