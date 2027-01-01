import { useEffect, useState, type ReactNode } from 'react'
import { ObjectSelectorLocalSDK } from '.'
import { ObjectSelectorContext } from './context'
import type { ObjectSelectorOptions } from './options'

interface Props {
    options:  ObjectSelectorOptions
    onClose:  () => void
    children: ReactNode
}



export function ObjectSelectorProvider({ options, onClose, children }: Props) {

    const [sdk] = useState(() => new ObjectSelectorLocalSDK(options, onClose))

    useEffect(() => {
        void sdk.actions.condition.loadProperty()

        return () => sdk.cleanup()
    }, [sdk])

    return (
        <ObjectSelectorContext value={sdk}>
            {children}
        </ObjectSelectorContext>
    )
}
