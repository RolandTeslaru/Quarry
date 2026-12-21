import { Ontology } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Detail, Details } from '@/components/Details'

interface Props {
    properties:   Ontology.Object.Instance['properties']
    className?:   string
    definitions?: Ontology.ObjectType['properties']
}



export function ObjectProperties({ properties, definitions, className }: Props) {
    return (
        <Details className={cn('wrap-anywhere', className)}>
            {Object.entries(properties).map(([name, value]) => (
                <Detail
                    key={name}
                    label={definitions?.[name]?.displayName ?? Ontology.Naming.getDisplayName(name)}
                >
                    <span className='whitespace-pre-wrap'>
                        {value === null ? <span className='type-secondary'>NULL</span> : String(value)}
                    </span>
                </Detail>
            ))}
        </Details>
    )
}
