import { Ontology } from '@quarry/shared/domain'
import { Icon } from '@quarry/standard-ui/icons'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import type { Row } from './list'

import LinkType  = Ontology.LinkType
import Wayfinder = Ontology.Wayfinder

interface Props {
    types: Wayfinder.Relationships['types']
    row:   Row | undefined
}



// The active link type: which way it's followed, its description, and what stores it.
export function Preview({ types, row }: Props) {

    if (!row)
        return <div className='bg-muted/30' />

    const { hop, linkType } = row

    const source = types[hop.source]
    const target = types[hop.target]

    return (
        <div className='flex min-h-0 flex-col gap-3 overflow-y-auto bg-muted/30 p-3'>
            <div className='flex min-w-0 flex-col'>
                <h2 className='wrap-anywhere text-sm font-medium'>{hop.name}</h2>
                <span className='type-secondary wrap-anywhere'>{linkType.name}</span>
            </div>

            {linkType.description
                ? <p className='type-secondary wrap-anywhere'>{linkType.description}</p>
                : <p className='type-secondary italic'>No description</p>}

            <section className='flex flex-col rounded-md border bg-background'>
                <h3 className='type-column-header border-b px-2.5 py-1.5'>Follows</h3>
                <TypeRow label='From' type={source} />
                <TypeRow label='To' type={target} />
            </section>

            <section className='flex flex-col rounded-md border bg-background'>
                <h3 className='type-column-header border-b px-2.5 py-1.5'>Linked by</h3>
                <Backing types={types} linkType={linkType} />
            </section>
        </div>
    )
}



function Backing({ types, linkType }: { types: Props['types']; linkType: LinkType }) {

    const { sides, backing } = linkType

    switch (backing.kind) {
        case 'object':
            return <TypeRow label='Object' type={types[backing.objectTypeRid]} />

        case 'foreign-key': {
            const { side, property } = backing.foreignKey

            return (
                <>
                    <TypeRow label='Key on' type={types[sides[side].objectTypeRid]} />
                    <div className='flex min-h-8 items-center gap-2 px-2.5 py-1 text-sm'>
                        <span className='type-secondary w-12 shrink-0'>Property</span>
                        <Icon name='key' size={14} className='shrink-0 text-muted-foreground' />
                        <span className='min-w-0 wrap-anywhere'>{Ontology.Naming.getDisplayName(property)}</span>
                    </div>
                </>
            )
        }

        case 'dataset':
            return <p className='px-2.5 py-1.5 text-sm'>A join dataset</p>
    }
}



interface TypeRowProps {
    label: string
    type:  Ontology.ObjectType.Meta | undefined
}



function TypeRow({ label, type }: TypeRowProps) {
    return (
        <div className='flex min-h-8 items-center gap-2 px-2.5 py-1 text-sm'>
            <span className='type-secondary w-12 shrink-0'>{label}</span>
            {type && <ObjectTypeIcon ui={type.ui} size={18} />}
            <span className='min-w-0 wrap-anywhere'>{type?.name ?? 'Unavailable'}</span>
        </div>
    )
}
