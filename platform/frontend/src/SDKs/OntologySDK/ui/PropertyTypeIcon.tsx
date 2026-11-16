import { LazyTooltip } from '@quarry/standard-ui/foundations/LazyTooltip'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'

// A property's type is always this glyph, never the word: the word is its tooltip.
export const PROPERTY_TYPE_ICONS: Record<Ontology.Property.Type, IconName> = {
    string:    'citation',
    integer:   'numerical',
    long:      'numerical',
    double:    'numerical',
    decimal:   'numerical',
    boolean:   'segmented-control',
    date:      'calendar',
    timestamp: 'time',
}

const PROPERTY_TYPE_LABELS: Record<Ontology.Property.Type, string> = {
    string:    'String',
    integer:   'Integer',
    long:      'Long',
    double:    'Double',
    decimal:   'Decimal',
    boolean:   'Boolean',
    date:      'Date',
    timestamp: 'Timestamp',
}

interface Props {
    type: Ontology.Property.Type
}

/** A property's type: its glyph on a small tile, named on hover. */
export function PropertyTypeIcon({ type }: Props) {
    return (
        <LazyTooltip content={PROPERTY_TYPE_LABELS[type]}>
            <span
                aria-label={PROPERTY_TYPE_LABELS[type]}
                className='grid size-5 shrink-0 place-items-center rounded border bg-muted/40 text-muted-foreground'
            >
                {/* Its own size and colour: selects resize and recolour every svg that has neither. */}
                <Icon name={PROPERTY_TYPE_ICONS[type]} className='size-3 text-foreground/60' />
            </span>
        </LazyTooltip>
    )
}
