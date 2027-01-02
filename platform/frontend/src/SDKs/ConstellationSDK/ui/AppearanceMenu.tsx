import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { ArrowItems, EdgeTypeItems, ToggleItem } from '@/components/Graph/AppearanceItems'
import { ConstellationSDK } from '../sdk'

interface Props {
    disabled?: boolean
}



// How the graph is drawn.
export function AppearanceMenu({ disabled }: Props) {

    const { edgeType, arrows, showLinkLabels, showNames, showTypes } = ConstellationSDK.useStore(s => s.document!.appearance)

    const { actions } = ConstellationSDK

    return (
        <App.Float.Toolbar.Menu icon='style' label='Appearance' disabled={disabled}>
            <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                    <Icon name='link' />
                    Links
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                    <EdgeTypeItems value={edgeType} onChange={type => actions.document.setAppearance({ edgeType: type })} />
                    <DropdownMenu.Separator />
                    <ToggleItem
                        label='Labels'
                        checked={showLinkLabels}
                        onChange={checked => actions.document.setAppearance({ showLinkLabels: checked })}
                    />
                </DropdownMenu.SubContent>
            </DropdownMenu.Sub>

            <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                    <Icon name='arrow-right' />
                    Arrows
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                    <ArrowItems value={arrows} onChange={value => actions.document.setAppearance({ arrows: value })} />
                </DropdownMenu.SubContent>
            </DropdownMenu.Sub>

            <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                    <Icon name='cube' />
                    Nodes
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                    <ToggleItem
                        label='Names'
                        checked={showNames}
                        onChange={checked => actions.document.setAppearance({ showNames: checked })}
                    />
                    <ToggleItem
                        label='Object types'
                        checked={showTypes}
                        onChange={checked => actions.document.setAppearance({ showTypes: checked })}
                    />
                </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
        </App.Float.Toolbar.Menu>
    )
}
