import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Ontology } from '@quarry/shared/domain'
import { OBJECT_TYPE_ICONS, TYPE_ACCENTS, ObjectTypeIcon } from './OntologyIcons'

interface Props {
    value:    Ontology.ObjectType.Ui
    onChange: (ui: Ontology.ObjectType.Ui) => void
    id?:      string
    /** The icons to choose from: an object type's, unless it's for another type (an action type's). */
    icons?:   readonly IconName[]
    preview?: typeof ObjectTypeIcon
}

/** A type's icon on its tile; clicking it opens the colours and icons to choose from. */
export function ObjectTypeUiPicker({
    value,
    onChange,
    id,
    icons = OBJECT_TYPE_ICONS,
    preview: Preview = ObjectTypeIcon,
}: Props) {
    return (
        <Popover.Root>
            <Popover.Trigger
                id={id}
                type='button'
                aria-label='Icon and colour'
                className='cursor-pointer rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
            >
                <Preview ui={value} size={32} />
            </Popover.Trigger>

            <Popover.Content align='start' className='flex w-72 flex-col gap-3 p-3'>
                <div role='radiogroup' aria-label='Colour' className='flex flex-wrap gap-1.5'>
                    {Object.keys(TYPE_ACCENTS).map(color => (
                        <button
                            key={color}
                            type='button'
                            role='radio'
                            aria-checked={value.color === color}
                            aria-label={color}
                            onClick={() => onChange({ ...value, color })}
                            className={cn(
                                'grid size-6 cursor-pointer place-items-center rounded-full',
                                TYPE_ACCENTS[color].tile,
                                TYPE_ACCENTS[color].text,
                                value.color === color && 'ring-2 ring-current',
                            )}
                        >
                            <span className='size-2.5 rounded-full bg-current' />
                        </button>
                    ))}
                </div>

                <div role='radiogroup' aria-label='Icon' className='grid grid-cols-8 gap-1'>
                    {icons.map(icon => (
                        <button
                            key={icon}
                            type='button'
                            role='radio'
                            aria-checked={value.icon === icon}
                            aria-label={icon}
                            onClick={() => onChange({ ...value, icon })}
                            className={cn(
                                'grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent',
                                value.icon === icon && 'bg-accent text-foreground',
                            )}
                        >
                            <Icon name={icon} size={14} classic />
                        </button>
                    ))}
                </div>
            </Popover.Content>
        </Popover.Root>
    )
}
