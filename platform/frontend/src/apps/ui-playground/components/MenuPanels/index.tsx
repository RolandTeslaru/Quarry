import { useState, type ReactNode } from 'react'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { App } from '@/AppKit'
import { FileList } from './file-list'
import { DEFAULT_SETTINGS, SettingsContext, type Settings } from './settings'
import { SharingPopover } from './sharing-popover'



// Menus and popovers that ask their question in place, by sliding to a panel, instead of opening a dialog.
export function MenuPanels() {

    const [settings, setSettings] = useState(DEFAULT_SETTINGS)

    return (
        <SettingsContext value={settings}>
            <App.Content>
                <div className='mx-auto flex w-full max-w-2xl flex-col gap-8 p-8'>
                    <Example title='Right-click menu and dropdown' description='Right-click a file, or use its ⋯ button.'>
                        <FileList />
                    </Example>

                    <Example title='Popover' description='Choose “Everyone in the workspace”. The others apply at once.'>
                        <SharingPopover />
                    </Example>
                </div>
            </App.Content>

            <App.RightSidebar>
                <Controls settings={settings} onChange={setSettings} />
            </App.RightSidebar>
        </SettingsContext>
    )
}



interface ExampleProps {
    title:       string
    description: string
    children:    ReactNode
}



function Example({ title, description, children }: ExampleProps) {
    return (
        <section className='flex flex-col gap-3'>
            <header>
                <h2 className='type-section-title'>{title}</h2>
                <p className='type-secondary'>{description}</p>
            </header>

            <div className='surface rounded-md border p-3'>{children}</div>
        </section>
    )
}



interface ControlsProps {
    settings: Settings
    onChange: (settings: Settings) => void
}



function Controls({ settings, onChange }: ControlsProps) {
    return (
        <div className='flex flex-col gap-5 p-4'>
            <Choice
                label='Ask for confirmation in'
                value={settings.confirmIn}
                options={{ panel: 'The menu', dialog: 'A dialog' }}
                onChange={confirmIn => onChange({ ...settings, confirmIn })}
            />

            <Choice
                label='The next action'
                value={settings.outcome}
                options={{ works: 'Works', fails: 'Fails' }}
                onChange={outcome => onChange({ ...settings, outcome })}
            />

            <label className='flex items-start gap-2 text-sm'>
                <Checkbox
                    className='mt-0.5'
                    checked={settings.guardsClicks}
                    onCheckedChange={checked => onChange({ ...settings, guardsClicks: checked === true })}
                />
                <span>
                    Ignore double clicks
                    <span className='block type-secondary'>A second click right after the first can’t confirm.</span>
                </span>
            </label>
        </div>
    )
}



interface ChoiceProps<Value extends string> {
    label:    string
    value:    Value
    options:  Record<Value, string>
    onChange: (value: Value) => void
}



function Choice<Value extends string>({ label, value, options, onChange }: ChoiceProps<Value>) {
    return (
        <div className='flex flex-col items-start gap-1.5'>
            <h3 className='type-label'>{label}</h3>
            <Tabs.Root value={value} onValueChange={next => onChange(next as Value)}>
                <Tabs.List aria-label={label} size='sm'>
                    {Object.entries<string>(options).map(([id, name]) => (
                        <Tabs.Trigger key={id} value={id}>{name}</Tabs.Trigger>
                    ))}
                </Tabs.List>
            </Tabs.Root>
        </div>
    )
}
