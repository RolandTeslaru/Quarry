import { Ontology } from '@quarry/shared/domain'
import { Content } from './Content'
import { Footer } from './Footer'
import { Nav } from './Nav'

interface Props {
    relationships: Ontology.Wayfinder.Relationships
}



// Where a search is put together: what it starts from and the steps it takes.
export function BuildingPanel({ relationships }: Props) {
    return (
        <div className='flex min-h-0 flex-1 flex-col'>
            <Nav />
            <Content relationships={relationships} />
            <Footer relationships={relationships} />
        </div>
    )
}
