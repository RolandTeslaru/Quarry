import { use } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { ConstellationSDK } from '../../../sdk'
import { StagingPanel } from '../StagingPanel'

interface Props {
    relationships: Ontology.Wayfinder.Relationships
}



export function Footer({ relationships }: Props) {

    const stack = use(PanelStackContext)

    function handleStage() {
        const isStaged = ConstellationSDK.actions.wayfinder.stage(relationships.hops)

        if (isStaged)
            stack.push(<StagingPanel relationships={relationships} />)
    }

    return (
        <div className='shrink-0 border-t p-2'>
            <Button intent='primary' icon='path-search' className='w-full' onClick={handleStage}>Stage query</Button>
        </div>
    )
}
