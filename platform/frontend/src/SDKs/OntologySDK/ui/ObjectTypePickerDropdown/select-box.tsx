import type { ComponentProps } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { selectTriggerClasses } from '@quarry/standard-ui/foundations/select'
import { Icon } from '@quarry/standard-ui/icons'
import { OntologySDK } from '../../sdk'
import { InitializationStatus } from '../InitializationStatus'
import { ObjectTypeIcon } from '../OntologyIcons'

interface Props extends Omit<ComponentProps<'button'>, 'value'> {
    value: string        // empty until a type is chosen
}



// Shows the chosen object type like any other select in a form. Opens the picker it's put inside.
export function ObjectTypeSelectBox({ value, ...props }: Props) {

    const rid = (value || null) as Ontology.ObjectType.Rid | null

    const [, [{ data: objectType }]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(rid)],
    )

    return (
        <button type='button' data-size='default' className={selectTriggerClasses()} {...props}>
            {!objectType && <span className='truncate text-muted-foreground'>Select object type…</span>}

            {objectType && (
                <span className='flex min-w-0 items-center gap-2'>
                    <ObjectTypeIcon ui={objectType.ui} size={18} />
                    <span className='truncate'>{objectType.name}</span>
                    <InitializationStatus status={objectType.initialization} />
                </span>
            )}

            <Icon name='chevron-down' className='size-4 opacity-50' />
        </button>
    )
}
