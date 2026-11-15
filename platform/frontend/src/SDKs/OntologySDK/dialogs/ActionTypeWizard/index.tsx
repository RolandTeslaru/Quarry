import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Library, Ontology } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import {
    DELETE_STEPS,
    FIELDS,
    KINDS,
    STEPS,
    Schema,
    getMappingRows,
    getSuggestedName,
    type FormInput,
    type FormOutput,
    type Kind,
    type StepId,
} from './constants'
import { ActionTypeStep } from './action-type-step'
import { MappingStep } from './mapping-step'
import { MetadataStep } from './metadata-step'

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

    const kind = form.watch('kind')
    const objectTypeRid = form.watch('objectTypeRid') as Ontology.ObjectType.Rid | undefined

    // Only the chosen one, in full: its properties are what the mapping maps.
    const [, [objectTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(objectTypeRid ?? null)],
    )

    const objectType = objectTypeRequest.data

    const steps = kind === 'delete' ? DELETE_STEPS : STEPS

    // Another object type: its own properties to map, and the parameter that picks one of its objects. Placed beside
    // it unless placed already.
    async function selectObjectType(rid: Ontology.ObjectType.Rid) {
        form.setValue('objectTypeRid', rid, { shouldValidate: true })

        const chosen = await OntologySDK.fetch(OntologySDK.query.objectType(rid))

        form.setValue('mappings', getMappingRows(chosen, form.getValues('kind')))

        form.setValue('objectParameter', {
            apiName:     Ontology.Naming.getCamelCase(chosen.apiName),
            displayName: chosen.name,
        })

        if (!form.getValues('parentRid'))
            form.setValue('parentRid', chosen.parentRid)
    }

    // Another kind starts the mapping over: what a property can come from depends on it.
    function selectKind(next: Kind) {
        form.setValue('kind', next, { shouldValidate: true })

        if (objectType)
            form.setValue('mappings', getMappingRows(objectType, next))
    }

    // Its names and icon after what it does and to what, unless the user chose their own.
    function suggestMetadata(objectType: Ontology.ObjectType) {
        const name = getSuggestedName(form.getValues('kind'), objectType)

        if (!dirtyFields.name)
            form.setValue('name', name)

        if (!dirtyFields.apiName)
            form.setValue('apiName', Ontology.Naming.getCamelCase(name))

        if (!dirtyFields.ui) {
            form.setValue('ui', {
                icon:  KINDS[form.getValues('kind')].icon,
                color: objectType.ui.color,
            })
        }
    }

    async function leaveStep(step: DialogSDK.WizardTemplate.Step): Promise<boolean> {
        const id = step.id as StepId

        if (!await form.trigger(FIELDS[id]))
            return false

        // The chosen one, whole: its name and accent are what the suggestions follow.
        if (id === 'action-type') {
            const rid        = form.getValues('objectTypeRid') as Ontology.ObjectType.Rid
            const objectType = await OntologySDK.fetch(OntologySDK.query.objectType(rid))

            suggestMetadata(objectType)
        }

        return true
    }

    // The API name follows the name while it's still what the name suggested.
    function rename(name: string) {
        const previous = form.getValues('name') ?? ''

        form.setValue('name', name, { shouldDirty: true, shouldValidate: true })

        if (form.getValues('apiName') === Ontology.Naming.getCamelCase(previous))
            form.setValue('apiName', Ontology.Naming.getCamelCase(name), { shouldValidate: true })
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
                renderStep={step => {
                    switch (step.id as StepId) {
                        case 'action-type':
                            return (
                                <ActionTypeStep
                                    form={form}
                                    onSelectObjectType={selectObjectType}
                                    onSelectKind={selectKind}
                                />
                            )

                        case 'mapping':
                            // Chosen by now (the first step's Next requires it), and read when it was chosen.
                            if (!objectType)
                                return <Spinner className='size-6' role='status' aria-label='Loading the object type' />

                            return <MappingStep form={form} objectType={objectType} />

                        case 'metadata':
                            return <MetadataStep form={form} onRename={rename} />

                        case 'location':
                            return (
                                <Form.Field control={form.control} name='parentRid' render={({ field }) => (
                                    <Form.Item>
                                        <Form.Label help='The project or folder in the Library where it’s kept, beside the data and types it belongs with.'>Location</Form.Label>
                                        <Form.Control>
                                            <ResourceInput
                                                value={(field.value as Library.Resource.Rid | undefined) ?? null}
                                                onChange={location => field.onChange(location.rid)}
                                                accept={['project', 'folder']}
                                                placeholder='Choose a project or folder…'
                                            />
                                        </Form.Control>
                                        <Form.Message />
                                    </Form.Item>
                                )} />
                            )
                    }
                }}
            />
        </Form.Root>
    )
}
