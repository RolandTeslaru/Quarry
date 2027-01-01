import { memo } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { ObjectTypeIcon } from '../../OntologyIcons'
import { Option } from '../Column'
import { LinkTypeSelectorContext } from '../sdk/context'

type Props = Pick<Ontology.ObjectType.Meta, 'rid' | 'name' | 'ui'>



// It reads only its own tick, as the link types do.
export const TargetOption = memo(function TargetOption({ rid, name, ui }: Props) {

    const [isTicked, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [
        s.targetRids.includes(rid),
        sdk.actions,
    ])

    return (
        <Option value={rid} checked={isTicked} onToggle={() => actions.toggleTarget(rid)}>
            <ObjectTypeIcon ui={ui} size={20} />
            <span className='min-w-0 flex-1 truncate'>{name}</span>
        </Option>
    )
})
