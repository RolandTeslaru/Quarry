import { Ontology } from '@quarry/shared/domain'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { StepFilters } from '../StepFilters'

import Wayfinder = Ontology.Wayfinder

interface Props {
    types:          Wayfinder.Relationships['types']
    // The object types that store the chosen links. Two link types can share one, and its filters.
    intermediaries: Ontology.ObjectType.Rid[]
    filters:        Wayfinder.Condition[]
    onChange:       (filters: Wayfinder.Condition[]) => void
}



export function LinkFilters({ types, intermediaries, filters, onChange }: Props) {

    function change(rid: Ontology.ObjectType.Rid, next: Wayfinder.Condition[]) {
        const others = filters.filter(filter => filter.objectTypeRid !== rid)

        onChange([...others, ...next])
    }

    return (
        <div className='flex h-full w-72 flex-col border-r'>
            <h3 className='type-column-header flex h-10 shrink-0 items-center border-b px-3'>Filter the links</h3>

            <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1.5'>
                {intermediaries.map(rid => (
                    <section key={rid} className='flex flex-col gap-1'>
                        <h4 className='flex items-center gap-2 px-1.5 py-1 text-sm font-medium'>
                            <ObjectTypeIcon ui={types[rid].ui} size={20} />
                            <span className='min-w-0 truncate'>{types[rid].name}</span>
                        </h4>
                        <StepFilters
                            rid={rid}
                            on='link'
                            filters={filters.filter(filter => filter.objectTypeRid === rid)}
                            onChange={next => change(rid, next)}
                        />
                    </section>
                ))}
            </div>
        </div>
    )
}
