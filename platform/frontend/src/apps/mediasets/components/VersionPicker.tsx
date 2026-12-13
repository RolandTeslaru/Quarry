import { Catalog } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { number } from '@/utils/format'

import Sequence = Catalog.Transaction.Sequence



interface Props {
    head:     Sequence
    sequence: Sequence | undefined
    onSelect: (sequence?: Sequence) => void
}



export function VersionPicker({ head, sequence, onSelect }: Props) {

    const current = sequence ?? head

    function next() {
        if (current + 1 >= head)
            onSelect()
        else
            onSelect(Sequence.parse(current + 1))
    }

    return (
        <div className='flex items-center gap-1 whitespace-nowrap'>
            <Button
                variant='minimal'
                size='icon-xs'
                icon='chevron-left'
                aria-label='Previous version'
                disabled={current <= 1}
                onClick={() => onSelect(Sequence.parse(current - 1))}
            />
            <span className='type-body tabular-nums'>
                {sequence === undefined && <span className='type-secondary hidden lg:inline'>Latest · </span>}
                Version {number(current)}
            </span>
            <Button
                variant='minimal'
                size='icon-xs'
                icon='chevron-right'
                aria-label='Next version'
                disabled={current === head}
                onClick={next}
            />
            {sequence !== undefined && (
                <Button size='xs' variant='minimal' onClick={() => onSelect()}>Latest</Button>
            )}
        </div>
    )
}
