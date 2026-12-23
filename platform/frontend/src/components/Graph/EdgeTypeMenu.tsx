import { Foundations, type Graph } from '@quarry/shared/domain'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { EDGE_TYPES } from './edges'

interface Props {
    value:     Graph.Edge.Type
    disabled?: boolean
    onSelect:  (type: Graph.Edge.Type) => void
}



export function EdgeTypeMenu({ value, disabled, onSelect }: Props) {
    return (
        <App.Float.Toolbar.Menu icon={EDGE_TYPES[value].icon} label='Edges' disabled={disabled}>
            {Foundations.getKeys(EDGE_TYPES).map(type => (
                <DropdownMenu.CheckboxItem key={type} checked={value === type} onSelect={() => onSelect(type)}>
                    <Icon name={EDGE_TYPES[type].icon} />
                    {EDGE_TYPES[type].label}
                </DropdownMenu.CheckboxItem>
            ))}
        </App.Float.Toolbar.Menu>
    )
}
