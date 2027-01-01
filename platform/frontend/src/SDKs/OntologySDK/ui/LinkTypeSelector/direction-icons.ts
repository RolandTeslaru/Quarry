import type { IconName } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'

export const DIRECTION_ICONS: Record<Ontology.LinkType.Direction, IconName> = {
    forward: 'arrow-right',
    reverse: 'arrow-left',
    both:    'arrows-horizontal',
}
