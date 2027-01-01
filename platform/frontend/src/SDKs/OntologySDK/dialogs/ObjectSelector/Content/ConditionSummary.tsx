import { Empty } from '@/components/Empty'
import { CONDITIONS } from '../sdk/conditions'
import { ObjectSelectorContext } from '../sdk/context'



// Instead of a list: these conditions match a property, not particular objects.
export function ConditionSummary() {

    const operator = ObjectSelectorContext.useStore(s => s.condition.operator)

    if (operator === 'present')
        return (
            <Empty
                icon='tick-circle'
                title={CONDITIONS.present}
                description='Matches whenever this property has a value.'
            />
        )

    return (
        <Empty
            icon='disable'
            title={CONDITIONS.missing}
            description='Matches whenever this property is empty.'
        />
    )
}
