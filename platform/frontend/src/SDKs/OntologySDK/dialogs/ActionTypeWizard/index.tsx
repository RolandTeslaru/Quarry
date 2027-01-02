import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Form } from '@quarry/standard-ui/foundations/form'
import { type Library, Ontology } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import {
    KINDS,
    Schema,
    getSuggestedName,
    type FormInput,
    type FormOutput,
} from './constants'
import { DELETE_STEPS, STEPS, type Step } from './steps'

export const ACTION_TYPE_WIZARD_DIALOG_ID = 'create-action-type'

/** A new action type: the object type it changes and how, where each property's value comes from, and its names. */
export function openCreateActionTypeDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push(ACTION_TYPE_WIZARD_DIALOG_ID, dialog => (
        <ActionTypeWizard parentRid={args.parentRid} dialog={dialog} />
    ))
}

interface Props {
    /** Where it goes, if known; otherwise beside its object type. */
    parentRid?: Library.Resource.Rid
    dialog:     DialogSDK.TemplateProps
}

/** The wizard from the first frame: the picker loads the object types to choose from, a page at a time. */
function ActionTypeWizard({ parentRid, dialog }: Props) {
    const form = useForm<FormInput, unknown, FormOutput>({
        resolver:      zodResolver(Schema),
        // Steps check themselves with trigger(), never a submit: re-check each field as it changes, so a fixed error clears.
        mode:          'onChange',
        defaultValues: {
            parentRid,
            kind:            'create',
            objectParameter: { apiName: '', displayName: '' },
            mappings:        {},
            name:            '',
            apiName:         '',
            description:     '',
            ui:              { icon: KINDS.create.icon, color: 'blue' },
        },
    })

    // Read here so the names' dirty state is kept: what the user typed isn't replaced by a suggestion.
    const { dirtyFields } = form.formState
    const submitting = form.formState.isSubmitting

    const steps = form.watch('kind') === 'delete' ? DELETE_STEPS : STEPS

    // Its names and icon after what it does and to what, unless the user chose their own.
    function suggestMetadata(objectType: Ontology.ObjectType) {
        if (!dirtyFields.name)
            form.setValue('name', getSuggestedName(form.getValues('kind'), objectType))

        // After the name as it is, suggested or typed.
        if (!dirtyFields.apiName)
            form.setValue('apiName', Ontology.Naming.getCamelCase(form.getValues('name')))

        if (!dirtyFields.ui) {
            form.setValue('ui', {
                icon:  KINDS[form.getValues('kind')].icon,
                color: objectType.ui.color,
            })
        }
    }

    async function leaveStep(step: Step): Promise<boolean> {
        if (!await form.trigger(step.fields))
            return false

        // The chosen one, whole: its name and accent are what the suggestions follow.
        if (step.id === 'action-type') {
            const rid        = form.getValues('objectTypeRid') as Ontology.ObjectType.Rid
            const objectType = await OntologySDK.fetch(OntologySDK.query.objectType.get(rid))

            suggestMetadata(objectType)
        }

        return true
    }

    async function submit(request: FormOutput) {
        try {
            const actionType = await OntologySDK.actions.actionType.create(request)

            NotificationSDK.toast.success(`Created action type ${actionType.name}`)
            DialogSDK.actions.pop(dialog.entry.dialogId)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <Form.Root {...form}>
            <DialogSDK.WizardTemplate
                {...dialog}
                title='Create an action type'
                icon='take-action'
                steps={steps}
                className='h-[min(680px,calc(100vh-64px))]'
                contentClassName='w-[720px]'
                onNext={leaveStep}
                onSubmit={form.handleSubmit(submit)}
                submitLabel='Create'
                submitting={submitting}
                footer={<ErrorNotice error={form.formState.errors.root?.message ?? null} />}
            />
        </Form.Root>
    )
}
