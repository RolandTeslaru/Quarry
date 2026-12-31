import { Button } from '@quarry/standard-ui/foundations/button'

interface Props {
    onStage: () => void
}



export function Footer({ onStage }: Props) {
    return (
        <div className='shrink-0 border-t p-2'>
            <Button intent='primary' icon='path-search' className='w-full' onClick={onStage}>Stage query</Button>
        </div>
    )
}
