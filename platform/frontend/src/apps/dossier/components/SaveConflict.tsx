import type { Editor } from '@tiptap/react'
import type { Dossier } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Callout } from '@quarry/standard-ui/foundations/callout'
import { ErrorNotice } from '@/components/ErrorNotice'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { useTask } from '@/hooks/useTask'

interface Props {
    rid:    Dossier.Rid
    editor: Editor
}



// Shown when the dossier was saved in another window, or by someone else, since this one opened it.
export function SaveConflict({ rid, editor }: Props) {

    const conflict = DossierSDK.useStore(state => state.documents[rid].status === 'conflict')

    const [task, withTask] = useTask()

    // An edit like any other to the editor, so Undo brings back what was here.
    const takeSaved = withTask(async () => {
        const content = await DossierSDK.actions.takeSaved(rid)

        editor.commands.setContent(content, { emitUpdate: false })
    })

    const keepDraft = withTask(() => DossierSDK.actions.keepDraft(rid))

    if (!conflict)
        return null

    // Below the ribbon, where the writer sees it however far down the page they are.
    return (
        <div className='surface-panel sticky top-26 z-10 mx-auto mb-2 w-full max-w-[820px] rounded-lg shadow-md'>
            <Callout intent='warning' role='alert' title='This dossier was changed somewhere else'>
                <p>Saving is paused so nothing gets overwritten. Which version do you want to keep?</p>
                <div className='flex gap-2 pt-2'>
                    <Button size='sm' loading={task.pending} onClick={takeSaved}>Load the other version</Button>
                    <Button size='sm' variant='minimal' disabled={task.pending} onClick={keepDraft}>
                        Keep mine and replace it
                    </Button>
                </div>
                <ErrorNotice error={task.error} />
            </Callout>
        </div>
    )
}
