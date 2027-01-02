import type { Graph } from '@quarry/shared/domain'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { ARROWS, EDGE_TYPES } from './edges'

// What a canvas's Appearance menu is made of. Choosing leaves it open, so you can see what each does.



interface EdgeTypeItemsProps {
    value:    Graph.Edge.Type
    onChange: (type: Graph.Edge.Type) => void
}

export function EdgeTypeItems({ value, onChange }: EdgeTypeItemsProps) {
    return (
        <DropdownMenu.RadioGroup value={value} onValueChange={type => onChange(type as Graph.Edge.Type)}>
            {Object.entries(EDGE_TYPES).map(([type, { label, icon }]) => (
                <DropdownMenu.RadioItem key={type} value={type} onSelect={keepOpen}>
                    <Icon name={icon} />
                    {label}
                </DropdownMenu.RadioItem>
            ))}
        </DropdownMenu.RadioGroup>
    )
}



interface ArrowItemsProps {
    value:    Graph.Edge.Arrows
    onChange: (arrows: Graph.Edge.Arrows) => void
}

export function ArrowItems({ value, onChange }: ArrowItemsProps) {
    return (
        <DropdownMenu.RadioGroup value={value} onValueChange={arrows => onChange(arrows as Graph.Edge.Arrows)}>
            {Object.entries(ARROWS).map(([arrows, label]) => (
                <DropdownMenu.RadioItem key={arrows} value={arrows} onSelect={keepOpen}>
                    {label}
                </DropdownMenu.RadioItem>
            ))}
        </DropdownMenu.RadioGroup>
    )
}



interface ToggleItemProps {
    label:    string
    checked:  boolean
    onChange: (checked: boolean) => void
}

export function ToggleItem({ label, checked, onChange }: ToggleItemProps) {
    return (
        <DropdownMenu.CheckboxItem checked={checked} onCheckedChange={onChange} onSelect={keepOpen}>
            {label}
        </DropdownMenu.CheckboxItem>
    )
}



function keepOpen(event: Event) {
    event.preventDefault()
}
