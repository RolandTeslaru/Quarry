import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { ArrowItems, EdgeTypeItems, ToggleItem } from '@/components/Graph/AppearanceItems'
import { EDGE_TYPES } from '@/components/Graph/edges'
import { LineageExplorerSDK } from '../../sdk'

interface Props {
    disabled?: boolean
}



// How the graph is drawn, and whether the key to its colours shows.
export function AppearanceMenu({ disabled }: Props) {

    const [{ edgeType, arrows }, isLegendVisible] = LineageExplorerSDK.useDocument(d => [d.appearance, d.legend.isVisible])

    const { actions } = LineageExplorerSDK

    return (
        <App.Float.Toolbar.Menu icon='style' label='Appearance' disabled={disabled}>
            <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                    <Icon name={EDGE_TYPES[edgeType].icon} />
                    Edges
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                    <EdgeTypeItems value={edgeType} onChange={type => actions.graph.setAppearance({ edgeType: type })} />
                </DropdownMenu.SubContent>
            </DropdownMenu.Sub>

            <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                    <Icon name='arrow-right' />
                    Arrows
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                    <ArrowItems value={arrows} onChange={value => actions.graph.setAppearance({ arrows: value })} />
                </DropdownMenu.SubContent>
            </DropdownMenu.Sub>

            <DropdownMenu.Separator />

            <ToggleItem label='Legend' checked={isLegendVisible} onChange={() => actions.legend.toggle()} />
        </App.Float.Toolbar.Menu>
    )
}
