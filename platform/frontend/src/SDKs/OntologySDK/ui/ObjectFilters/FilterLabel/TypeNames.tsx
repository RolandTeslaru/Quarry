import type { Ontology } from '@quarry/shared/domain'
import { getTypeName } from '../names'
import { ObjectFiltersContext } from '../sdk/context'

interface Props {
    rids: Ontology.ObjectType.Rid[]
}



export function TypeNames({ rids }: Props) {

    const [, [{ data: types = {} }]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.objectType.meta.getMany(rids)],
    )

    return rids.map(rid => getTypeName(types, rid)).join(' or ')
}
