import { use, useEffect } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { ConstellationSDK } from '../../../sdk'
import { Footer } from './Footer'
import { PathCard } from './PathCard'

interface Props {
    relationships: Ontology.Wayfinder.Relationships
}



// The paths a search comes down to, to tick and run.
export function StagingPanel({ relationships }: Props) {

    const stack = use(PanelStackContext)

    const { plan, included, results, running } = ConstellationSDK.useStore(s => s.wayfinder.run!)

    const { actions } = ConstellationSDK

    // Out of sight, it doesn't go on to the next path.
    useEffect(() => () => actions.wayfinder.pause(), [actions])

    return (
        <div className='flex min-h-0 flex-1 flex-col'>
            <div className='flex items-center justify-between border-b p-3'>
                <Button variant='minimal' icon='chevron-left' disabled={running} onClick={stack.pop}>Edit</Button>
                <h3 className='text-sm font-medium'>Query paths</h3>
                <span className='type-secondary'>{Object.keys(results).length} / {included.size}</span>
            </div>

            <div className='min-h-0 flex-1 space-y-3 overflow-y-auto p-3'>
                {plan.partial && <p className='type-secondary'>Planning limit reached. Only some paths are shown.</p>}
                {!plan.paths.length && (
                    <p className='type-secondary'>No compatible path. Check the start's type and each step's relationship.</p>
                )}
                {plan.paths.map((path, index) => (
                    <PathCard
                        key={index}
                        relationships={relationships}
                        path={path}
                        index={index}
                    />
                ))}
            </div>

            <Footer />
        </div>
    )
}
