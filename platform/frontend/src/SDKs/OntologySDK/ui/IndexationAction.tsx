import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { useTask } from '@/hooks/useTask'
import { OntologySDK } from '../sdk'
import { InitializationStatus } from './InitializationStatus'

interface IndexationActionProps {
    objectType: Ontology.ObjectType
}



export function IndexationAction({ objectType }: IndexationActionProps) {
    const [task, withTask] = useTask()
    const actions          = OntologySDK.actions.objectType

    if (objectType.initialization === 'pending')
        return <InitializationStatus status={objectType.initialization} />

    if (objectType.initialization === 'failed')
        return (
            <div className='flex min-w-0 items-center gap-2'>
                <span
                    role='alert'
                    title={objectType.initializationError ?? undefined}
                    className='max-w-80 truncate text-sm text-destructive'
                >
                    {objectType.initializationError}
                </span>
                <Button
                    icon='refresh'
                    loading={task.pending}
                    onClick={withTask(() => actions.retryInitialization(objectType.rid))}
                >
                    Retry initialization
                </Button>
            </div>
        )

    return (
        <Button
            icon='anvil'
            loading={task.pending}
            onClick={withTask(() => actions.startIndexation(objectType))}
        >
            Index
        </Button>
    )
}
