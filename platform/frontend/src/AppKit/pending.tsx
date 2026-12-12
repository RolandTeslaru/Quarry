import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { SafeArea } from './layout'

export function Pending() {
    return (
        <SafeArea className='grid h-full place-items-center'>
            <Spinner className='size-6' role='status' aria-label='Opening resource' />
        </SafeArea>
    )
}
