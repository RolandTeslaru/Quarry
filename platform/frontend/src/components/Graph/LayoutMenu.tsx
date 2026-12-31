import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { type Layout, LAYOUTS } from './layouts'

interface Props {
    disabled?: boolean
    onSelect:  (layout: Layout) => void
}



export function LayoutMenu({ disabled, onSelect }: Props) {
    return (
        <App.Float.Toolbar.Menu icon='layout-auto' label='Layout' disabled={disabled}>
            {Object.keys(LAYOUTS).map(layout => (
                <DropdownMenu.Item key={layout} onSelect={() => onSelect(layout)}>
                    <Icon name={LAYOUTS[layout].icon} />
                    {LAYOUTS[layout].label}
                </DropdownMenu.Item>
            ))}
        </App.Float.Toolbar.Menu>
    )
}
