import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { ConstellationSDK } from '../../../sdk'
import { getLinkCount } from './format'



export function Footer() {

    const [run, edges] = ConstellationSDK.useStore(s => [s.wayfinder.run!, s.document!.edges])

    const { included, results, running, pauseOnMatch } = run

    const { actions, selectors } = ConstellationSDK

    const isStarted  = Object.keys(results).length > 0
    const isFinished = selectors.wayfinder.isFinished(run)
    const newLinks   = selectors.wayfinder.getNewLinks(run, selectors.getLinks(edges))

    let runLabel = 'Run'

    if (isStarted)
        runLabel = 'Resume'

    let emptyText = 'No links returned.'

    if (selectors.wayfinder.hasMatches(run))
        emptyText = 'All matching links are already on the canvas.'

    return (
        <div className='space-y-3 border-t p-3'>
            <label className='flex items-center gap-2 text-sm'>
                <Checkbox
                    checked={pauseOnMatch}
                    onCheckedChange={checked => actions.wayfinder.setPauseOnMatch(checked === true)}
                />
                Pause after a match
            </label>

            <div className='flex gap-2'>
                {running && (
                    <Button icon='pause' className='flex-1' onClick={actions.wayfinder.pause}>
                        Pause after path
                    </Button>
                )}
                {!running && !isFinished && (
                    <Button icon='play' intent='primary' className='flex-1'
                        disabled={!included.size}
                        onClick={() => void actions.wayfinder.run()}
                    >
                        {runLabel}
                    </Button>
                )}
                {!running && isStarted && (
                    <Button icon='refresh' onClick={actions.wayfinder.clearResults}>Reset</Button>
                )}
            </div>

            {isFinished && !newLinks.length && <p role='status' className='type-secondary'>{emptyText}</p>}

            {newLinks.length > 0 && (
                <Button className='w-full' intent='primary' icon='send-to-graph'
                    disabled={running}
                    onClick={() => actions.document.connect(newLinks)}
                >
                    Add {getLinkCount(newLinks.length)} to canvas
                </Button>
            )}
        </div>
    )
}
