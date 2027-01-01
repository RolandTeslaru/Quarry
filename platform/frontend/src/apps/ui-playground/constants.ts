import type { ComponentType } from 'react'
import type { IconName } from '@quarry/standard-ui/icons'
import { MenuPanels } from './components/MenuPanels'

interface Experiment {
    label:     string
    icon:      IconName

    // Fills the app's content, and the right sidebar with its controls.
    Component: ComponentType
}

export const EXPERIMENTS: Record<string, Experiment> = {
    'menu-panels': {
        label:     'Menu panels',
        icon:      'menu',
        Component: MenuPanels,
    },
}
