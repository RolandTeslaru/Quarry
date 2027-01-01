import { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { ListView } from '@/components/ListView'
import { ObjectTypeIcon } from '../../OntologyIcons'
import { ObjectFiltersContext } from '../sdk/context'

import ObjectType = Ontology.ObjectType

interface Props {
    types: ObjectType.Meta[]
}



export function TypeRows({ types }: Props) {
    return types.map(({ rid, name, ui }) => <TypeRow key={rid} rid={rid} name={name} ui={ui} />)
}



type RowProps = Pick<ObjectType.Meta, 'rid' | 'name' | 'ui'>



function TypeRow({ rid, name, ui }: RowProps) {

    const [isSelected, actions] = ObjectFiltersContext.useStore((s, sdk) => [
        s.selectors.objectTypeRids(s).includes(rid),
        sdk.actions,
    ])

    return (
        <label className='flex h-8 cursor-pointer items-center gap-2 rounded px-2 hover:bg-accent'>
            <Checkbox checked={isSelected} onCheckedChange={() => actions.toggleObjectType(rid)} />
            <ObjectTypeIcon ui={ui} />
            <span className='min-w-0 flex-1 truncate text-sm'>{name}</span>
        </label>
    )
}



export function TypeSkeleton() {
    return (
        <ListView.Skeleton
            checkbox
            striped={false}
            count={10}
            iconClassName='size-5'
            aria-label='Loading object types'
        />
    )
}
