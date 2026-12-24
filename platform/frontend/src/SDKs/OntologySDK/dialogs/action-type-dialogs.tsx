import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Select } from '@quarry/standard-ui/foundations/select'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Ontology } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ErrorNotice } from '@/components/ErrorNotice'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { OntologySDK } from '../sdk'
import { ObjectInstanceInput } from '../ui/ObjectInstanceInput'
import { ActionTypeIcon } from '../ui/OntologyIcons'

import ActionType = Ontology.ActionType
import Parameter  = Ontology.ActionType.Parameter
import Property   = Ontology.Property

type FormValues = Record<string, string | Ontology.Object.Meta | null>

// Each field as its type's value: undefined for one left empty, which executing leaves out.
type FormOutput = Record<string, Property.Value | undefined>

type Parameters = Ontology.API.Kinetic.ExecuteAction.Request['parameters']

// What a field that doesn't read as its type says.
const TYPE_PROBLEMS: Record<Property.Type, string> = {
    string:    'Enter text',
    integer:   'Enter a whole number',
    long:      'Enter a whole number',
    double:    'Enter a number',
    decimal:   'Enter a number',
    boolean:   'Choose true or false',
    date:      'Enter a date',
    timestamp: 'Enter a date and time',
}

/** Executes an action type: a field per parameter, in form order. */
export function openExecuteActionDialog(actionType: ActionType) {
    DialogSDK.actions.push(`execute-action-${actionType.rid}`, dialog => (
        <ExecuteActionDialog actionType={actionType} dialog={dialog} />
    ))
}

interface ExecuteActionDialogProps {
    actionType: ActionType
    dialog:     DialogSDK.TemplateProps
}

function ExecuteActionDialog({ actionType, dialog }: ExecuteActionDialogProps) {
    const parameters = Object.entries(actionType.parameters)

    const form = useForm<FormValues, unknown, FormOutput>({
        resolver:      zodResolver(getSchema(actionType)),
        defaultValues: Object.fromEntries(
            parameters.map(([apiName, parameter]) => [
                apiName,
                Parameter.getObjectTypeRid(parameter) ? null : '',
            ]),
        ),
    })

    const submitting = form.formState.isSubmitting

    async function submit(values: FormOutput) {
        const given: Parameters = {}

        for (const [apiName] of parameters) {
            const value = values[apiName]

            if (value !== undefined)
                given[apiName] = value
        }

        try {
            const edits = await OntologySDK.actions.actionType.execute(actionType.rid, { parameters: given })

            NotificationSDK.toast.success(`Executed ${actionType.name}`, { description: getEditsLabel(edits) })
            DialogSDK.actions.pop(dialog.entry.dialogId)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <DialogSDK.Template {...dialog} dismissible={!submitting} className='max-h-[min(640px,calc(100dvh-96px))] w-[min(560px,calc(100vw-32px))]'>
            <Dialog.Header>
                <Dialog.Title className='flex items-center gap-2'>
                    <ActionTypeIcon ui={actionType.ui} />
                    {actionType.name}
                </Dialog.Title>
            </Dialog.Header>
            <Dialog.Description className={actionType.description ? 'px-4 type-secondary' : 'sr-only'}>
                {actionType.description ?? 'Fill in its fields, then execute it.'}
            </Dialog.Description>

            <Form.Root {...form}>
                <form onSubmit={form.handleSubmit(submit)} autoComplete='off' className='flex min-h-0 flex-col'>
                    <Dialog.Body>
                        <fieldset disabled={submitting} className='flex flex-col gap-4'>
                            {parameters.map(([apiName, parameter]) => (
                                <ParameterField key={apiName} form={form} apiName={apiName} parameter={parameter} />
                            ))}
                        </fieldset>

                        <ErrorNotice error={form.formState.errors.root?.message ?? null} />
                    </Dialog.Body>

                    <Dialog.Footer>
                        <Dialog.Cancel disabled={submitting}>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary' icon='take-action' loading={submitting}>
                            Execute
                        </Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}

interface ParameterFieldProps {
    form:      ReturnType<typeof useForm<FormValues, unknown, FormOutput>>
    apiName:   ActionType.Parameter.ApiName
    parameter: ActionType.Parameter
}

function ParameterField({ form, apiName, parameter }: ParameterFieldProps) {

    const objectTypeRid = Parameter.getObjectTypeRid(parameter)

    return (
        <Form.Field
            control={form.control}
            name={apiName}
            render={({ field }) => {
                const { value, ...input } = field

                let control

                if (objectTypeRid) {
                    control = (
                        <Form.Control>
                            <ObjectInstanceInput
                                ref={input.ref}
                                value={typeof value === 'string' ? null : value}
                                onChange={input.onChange}
                                onBlur={input.onBlur}
                                filters={[{
                                    type: 'objectType',
                                    rids: [objectTypeRid],
                                }]}
                            />
                        </Form.Control>
                    )
                } else if (parameter.type === 'boolean') {
                    control = (
                        <Select.Root value={String(value)} onValueChange={input.onChange}>
                            <Form.Control>
                                <Select.Trigger size='default'>
                                    <Select.Value placeholder={parameter.required ? 'Choose…' : 'Unchanged'} />
                                </Select.Trigger>
                            </Form.Control>
                            <Select.Content>
                                <Select.Item value='true'>True</Select.Item>
                                <Select.Item value='false'>False</Select.Item>
                            </Select.Content>
                        </Select.Root>
                    )
                } else {
                    control = (
                        <Form.Control>
                            <Input {...input} value={String(value)} type={getInputType(parameter.type)} />
                        </Form.Control>
                    )
                }

                return (
                    <Form.Item>
                        <Form.Label help={parameter.description ?? undefined}>{parameter.displayName}</Form.Label>
                        {control}
                        <Form.Message />
                    </Form.Item>
                )
            }}
        />
    )
}



/** The Library's trash dialog, trashing through Ontology so its lists drop it. */
export function openTrashActionTypeDialog(actionType: ActionType) {
    LibrarySDK.dialogs.resource.openTrash(actionType, () => OntologySDK.actions.actionType.trash(actionType))
}

// A field per parameter: required ones must be filled; each reads as its parameter's type.
function getSchema(actionType: ActionType) {
    const fields = Object.entries(actionType.parameters).map(
        ([apiName, parameter]) => [apiName, getFieldSchema(parameter)] as const,
    )

    return z.object(Object.fromEntries(fields))
}

function getFieldSchema(parameter: ActionType.Parameter) {

    const input = Parameter.getObjectTypeRid(parameter)
        ? z.transform((instance: Ontology.Object.Meta | null) => instance ? Ontology.Object.getPrimaryKey(instance.rid) : '')
        : z.string().trim()

    return input.transform((text, context) => {
        if (text === '') {
            if (parameter.required)
                context.addIssue({ code: 'custom', message: `${parameter.displayName} is required` })

            return undefined
        }

        if (parameter.type === 'objectRef')
            return text

        const value = parseValue(text, parameter.type)

        if (parameter.foreignKey && parameter.type === 'long' && !Number.isSafeInteger(value)) {
            context.addIssue({ code: 'custom', message: 'This primary key exceeds the supported integer precision' })
            return z.NEVER
        }

        if (value === undefined) {
            context.addIssue({ code: 'custom', message: TYPE_PROBLEMS[parameter.type] })

            return z.NEVER
        }

        return value
    })
}

// What the field holds, as its type's value; undefined if it doesn't read as one.
function parseValue(text: string, type: Property.Type): Property.Value | undefined {
    const number = Number(text)

    switch (type) {
        case 'string':
        case 'date':
            return text

        case 'integer':
        case 'long':
            return Number.isInteger(number) ? number : undefined

        case 'double':
            return Number.isFinite(number) ? number : undefined

        // Stored as a string, to keep its precision.
        case 'decimal':
            return Number.isFinite(number) ? text : undefined

        case 'boolean':
            return text === 'true'

        case 'timestamp': {
            const time = new Date(text)

            return Number.isNaN(time.getTime()) ? undefined : time.toISOString()
        }
    }
}

function getInputType(type: ActionType.Parameter.Type): string {
    switch (type) {
        case 'date':
            return 'date'

        case 'timestamp':
            return 'datetime-local'

        default:
            return 'text'
    }
}

function getEditsLabel(edits: Ontology.Edit[]): string {
    return edits.length === 1 ? '1 edit' : `${edits.length} edits`
}
