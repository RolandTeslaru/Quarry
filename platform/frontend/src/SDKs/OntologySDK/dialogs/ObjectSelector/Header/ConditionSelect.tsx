import { Select } from '@quarry/standard-ui/foundations/select'
import { CONDITIONS, type Operator } from '../sdk/conditions'
import { ObjectSelectorContext } from '../sdk/context'

interface Props {
    conditions: readonly Operator[]
    property:   string
}



export function ConditionSelect({ conditions, property }: Props) {

    const [operator, actions] = ObjectSelectorContext.useStore((s, sdk) => [s.condition.operator, sdk.actions])

    return (
        <Select.Root value={operator} onValueChange={next => actions.condition.changeOperator(next as Operator)}>
            <Select.Trigger size='sm' aria-label={`${property} condition`} className='w-auto shrink-0'>
                <Select.Value />
            </Select.Trigger>
            <Select.Content>
                {conditions.map(key => (
                    <Select.Item key={key} value={key}>{CONDITIONS[key]}</Select.Item>
                ))}
            </Select.Content>
        </Select.Root>
    )
}
