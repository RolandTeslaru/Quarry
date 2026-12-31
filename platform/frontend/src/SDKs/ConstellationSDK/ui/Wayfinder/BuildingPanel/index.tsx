import { use, useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { ConstellationSDK } from '../../../sdk'
import { StagingPanel } from '../StagingPanel'
import { Content } from './Content'
import { Footer } from './Footer'
import { Nav } from './Nav'

import Wayfinder = Ontology.Wayfinder

interface Props {
    relationships: Wayfinder.Relationships
}



// Where a search is put together: what it starts from and the steps it takes.
export function BuildingPanel({ relationships }: Props) {

    const stack = use(PanelStackContext)

    const [startMissing, setStartMissing] = useState(false)

    function handleStage() {
        const { start, steps } = ConstellationSDK.state.view.search.search

        setStartMissing(!start.types.length)

        if (!start.types.length)
            return

        const plan = Wayfinder.planPaths(relationships.hops, start, steps)

        stack.push(<StagingPanel relationships={relationships} plan={plan} />)
    }

    return (
        <div className='flex min-h-0 flex-1 flex-col'>
            <Nav />
            <Content relationships={relationships} startMissing={startMissing} />
            <Footer onStage={handleStage} />
        </div>
    )
}
