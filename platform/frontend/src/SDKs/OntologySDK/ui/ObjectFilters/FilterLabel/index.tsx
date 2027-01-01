import type { ReactNode } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { describeCondition } from '../names'
import { LinkedToLabel } from './LinkedToLabel'
import { PropertyName } from './PropertyCondition'
import { ReferencedByLabel } from './ReferencedByLabel'
import { TypeNames } from './TypeNames'

interface Props {
    filter:    Ontology.Query.Filter
    editable?: boolean
}



// A filter as a sentence, such as "Keeping objects where Name is Tallinn".
export function FilterLabel({ filter, editable }: Props) {
    switch (filter.type) {
        case 'objectType':
            return (
                <Sentence start='Keeping objects of type' editable={editable}>
                    <TypeNames rids={filter.rids} />
                </Sentence>
            )

        case 'property':
            return (
                <Sentence start={<>Keeping objects where <PropertyName filter={filter} /></>} editable={editable}>
                    {describeCondition(filter)}
                </Sentence>
            )

        case 'linkedTo':
            return (
                <Sentence start='Linked to' editable={editable}>
                    <LinkedToLabel filter={filter} />
                </Sentence>
            )

        case 'referencedBy':
            return (
                <Sentence start='Keeping objects linked from' editable={editable}>
                    <ReferencedByLabel filter={filter} />
                </Sentence>
            )
    }
}



interface SentenceProps {
    start:     ReactNode
    editable?: boolean
    children:  ReactNode
}



function Sentence({ start, editable, children }: SentenceProps) {
    return (
        <span className='wrap-anywhere'>
            {start}{' '}
            <span className={cn('font-medium', editable && 'underline decoration-dotted underline-offset-4')}>
                {children}
            </span>
        </span>
    )
}
