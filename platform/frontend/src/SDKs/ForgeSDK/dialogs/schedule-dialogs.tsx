import { useForm, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { AlertDialog } from '@quarry/standard-ui/foundations/alertDialog'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Textarea } from '@quarry/standard-ui/foundations/textarea'
import { Dataset, Forge, Foundations, Library } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { ResourceListInput } from '@/SDKs/LibrarySDK/ui/ResourceListInput'
import { ChoiceList, type Choice } from '@/SDKs/OntologySDK/ui/ChoiceList'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ForgeSDK } from '../sdk'
import { getPreset, SCHEDULE_EVENTS, SCHEDULE_PRESETS, type SchedulePreset } from '../ui/scheduleTriggers'

import Schedule = Forge.Schedule

const CUSTOM = 'custom'

type Repeat = SchedulePreset | typeof CUSTOM

// Custom first only for z.enum, which needs a first element: the menu lists it last.
const REPEATS: [Repeat, ...Repeat[]] = [CUSTOM, ...Foundations.getKeys(SCHEDULE_PRESETS)]

// The browser's own zone first: where "03:00" most likely means the user's 03:00.
const LOCAL_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

const TIME_ZONES = Intl.supportedValuesOf('timeZone')

const RETRIES = ['0', '1', '2', '3'] as const

type TriggerType = Schedule.Trigger['type']

const TRIGGER_CHOICES: Record<TriggerType, Choice> = {
    time: {
        icon:        'time',
        title:       'At set times',
        description: 'Every hour, every day at 03:00, or any cron.',
    },
    event: {
        icon:        'lightning',
        title:       'When datasets change',
        description: 'When any of the datasets you pick is updated or built.',
    },
}

type TargetType = 'manual' | 'upstream'

const TARGET_CHOICES: Record<TargetType, Choice> = {
    manual: {
        icon:        'th',
        title:       'Just these datasets',
        description: 'Runs the recipes that write them, reading their inputs as they are.',
    },
    upstream: {
        icon:        'data-lineage',
        title:       'These and what they depend on',
        description: 'First rebuilds every out-of-date dataset upstream of them.',
    },
}

const FAILURES: Record<Forge.Build.FailureStrategy.OnJobFailure, string> = {
    'cancel-descendants': 'Cancel only what depends on it',
    'cancel-build':       'Cancel the whole build',
}

// Every field the wizard asks for; the trigger's fields are checked by its kind when Next leaves the step.
const Schema = z.object({
    triggerType:        z.enum(['time', 'event']),
    repeat:             z.enum(REPEATS),
    cron:               z.string().trim(),
    timeZone:           Schedule.Trigger.TimeZone,
    event:              Schedule.Trigger.Event,
    triggerDatasetRids: Dataset.Rid.array(),
    targetType:         z.enum(['manual', 'upstream']),
    targetRids:         Library.Resource.Rid.array().min(1, 'Add a dataset to build'),
    forceBuild:         z.boolean(),
    onJobFailure:       Forge.Build.FailureStrategy.OnJobFailure,
    jobRetryCount:      z.enum(RETRIES),
    name:               z.string().trim().min(1, 'Give it a name').pipe(Library.Resource.Name),
    description:        z.string().trim().transform(value => value || null),
    parentRid:          z.string({ error: 'Choose a project or folder' }).pipe(Library.Resource.Rid),
})

type FormInput  = z.input<typeof Schema>
type FormOutput = z.output<typeof Schema>

type ScheduleForm = UseFormReturn<FormInput, unknown, FormOutput>

const STEPS = [
    { id: 'trigger',  title: 'Trigger',       description: 'When it starts a build: at set times, or when datasets change.' },
    { id: 'target',   title: 'Target',        description: 'What each build builds, and what happens when a job fails.' },
    { id: 'location', title: 'Save location', description: 'Its name, and where it’s kept in the Library.' },
] as const

type StepId = (typeof STEPS)[number]['id']

/** What each step asks for — validated before Next leaves it. */
const FIELDS: Record<StepId, (keyof FormInput)[]> = {
    trigger:  ['triggerType', 'repeat', 'cron', 'timeZone', 'event', 'triggerDatasetRids'],
    target:   ['targetType', 'targetRids', 'forceBuild', 'onJobFailure', 'jobRetryCount'],
    location: ['name', 'description', 'parentRid'],
}

// Editing one: its name and place are the Library's, so only what it fires on and builds.
const EDIT_STEPS = STEPS.filter(step => step.id !== 'location')

const NEW_SCHEDULE: Omit<FormInput, 'parentRid'> = {
    triggerType:        'time',
    repeat:             'daily',
    cron:               '',
    timeZone:           LOCAL_TIME_ZONE,
    event:              'dataset-updated',
    triggerDatasetRids: [],
    targetType:         'manual',
    targetRids:         [],
    forceBuild:         false,
    onJobFailure:       'cancel-descendants',
    jobRetryCount:      '0',
    name:               '',
    description:        '',
}

/** A new schedule: when it fires, what its builds build, and where it's kept. */
export function openCreateScheduleDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push('create-schedule', dialog => (
        <CreateScheduleWizard parentRid={args.parentRid} dialog={dialog} />
    ))
}

/** What it fires on and builds, edited: the create wizard's first two steps, filled in from it. */
export function openEditScheduleDialog(schedule: Schedule) {
    DialogSDK.actions.push(`edit-schedule-${schedule.rid}`, dialog => (
        <EditScheduleWizard schedule={schedule} dialog={dialog} />
    ))
}

/** Asks before trashing: it stops firing. */
export function openTrashScheduleDialog(schedule: Schedule) {
    DialogSDK.actions.push(`trash-schedule-${schedule.rid}`, dialog => (
        <DialogSDK.AlertTemplate
            {...dialog}
            type='danger'
            className='w-[min(480px,calc(100vw-32px))]'
            approveLabel='Move to trash'
            // The action reports its own failure.
            onApprove={() => void ForgeSDK.actions.schedule.trash(schedule).catch(() => {})}
        >
            <AlertDialog.Title>Move “{schedule.name}” to the trash?</AlertDialog.Title>
            <AlertDialog.Description>
                It stops starting builds. The builds it already started stay in Forge.
            </AlertDialog.Description>
        </DialogSDK.AlertTemplate>
    ))
}

interface CreateProps {
    /** Where it goes, if known (the Library folder it was started from); chosen in the last step otherwise. */
    parentRid?: Library.Resource.Rid
    dialog:     DialogSDK.TemplateProps
}

function CreateScheduleWizard({ parentRid, dialog }: CreateProps) {
    const form = useScheduleForm({ ...NEW_SCHEDULE, parentRid })

    async function submit(values: FormOutput) {
        try {
            const schedule = await ForgeSDK.actions.schedule.create({
                ...getDefinition(values),
                name:        values.name,
                description: values.description,
                parentRid:   values.parentRid,
            })

            NotificationSDK.toast.success(`Created schedule ${schedule.name}`)
            DialogSDK.actions.pop(dialog.entry.dialogId)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <ScheduleWizard
            form={form}
            dialog={dialog}
            title='Create a schedule'
            steps={STEPS}
            submitLabel='Create'
            onSubmit={submit}
        />
    )
}

interface EditProps {
    schedule: Schedule
    dialog:   DialogSDK.TemplateProps
}

function EditScheduleWizard({ schedule, dialog }: EditProps) {
    const form = useScheduleForm(getValues(schedule))

    async function submit(values: FormOutput) {
        try {
            await ForgeSDK.actions.schedule.replace(schedule.rid, getDefinition(values))

            NotificationSDK.toast.success(`Saved ${schedule.name}`)
            DialogSDK.actions.pop(dialog.entry.dialogId)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <ScheduleWizard
            form={form}
            dialog={dialog}
            title={`Edit ${schedule.name}`}
            steps={EDIT_STEPS}
            submitLabel='Save'
            onSubmit={submit}
        />
    )
}

function useScheduleForm(defaultValues: Partial<FormInput>): ScheduleForm {
    return useForm<FormInput, unknown, FormOutput>({
        resolver:      zodResolver(Schema),
        // Steps check themselves with trigger(), never a submit: re-check each field as it changes, so a fixed error clears.
        mode:          'onChange',
        defaultValues,
    })
}

interface ScheduleWizardProps {
    form:        ScheduleForm
    dialog:      DialogSDK.TemplateProps
    title:       string
    steps:       readonly (typeof STEPS)[number][]
    submitLabel: string
    onSubmit:    (values: FormOutput) => Promise<void>
}

/** The steps, creating or editing: each checks its own fields before Next leaves it. */
function ScheduleWizard({ form, dialog, title, steps, submitLabel, onSubmit }: ScheduleWizardProps) {
    async function leaveStep(step: DialogSDK.WizardTemplate.Step): Promise<boolean> {
        const id = step.id as StepId

        if (!await form.trigger(FIELDS[id]))
            return false

        if (id === 'trigger')
            return checkTrigger(form)

        return true
    }

    return (
        <Form.Root {...form}>
            <DialogSDK.WizardTemplate
                {...dialog}
                title={title}
                icon='calendar'
                steps={steps}
                className='h-[min(680px,calc(100vh-64px))]'
                contentClassName='w-[720px]'
                onNext={leaveStep}
                onSubmit={form.handleSubmit(onSubmit)}
                submitLabel={submitLabel}
                submitting={form.formState.isSubmitting}
                footer={<ErrorNotice error={form.formState.errors.root?.message ?? null} />}
                renderStep={step => {
                    switch (step.id as StepId) {
                        case 'trigger':
                            return <TriggerStep form={form} />

                        case 'target':
                            return <TargetStep form={form} />

                        case 'location':
                            return <LocationStep form={form} />
                    }
                }}
            />
        </Form.Root>
    )
}

// What the schema can't say alone: a custom time needs a cron, an event needs datasets to watch.
function checkTrigger(form: ScheduleForm): boolean {
    const { triggerType, repeat, cron, triggerDatasetRids } = form.getValues()

    if (triggerType === 'time' && repeat === CUSTOM && !Schedule.Trigger.Cron.safeParse(cron).success) {
        form.setError('cron', { message: 'Write five fields: minute, hour, day of the month, month, day of the week' })

        return false
    }

    if (triggerType === 'event' && triggerDatasetRids.length === 0) {
        form.setError('triggerDatasetRids', { message: 'Add a dataset to watch' })

        return false
    }

    return true
}

/**
 * A schedule as the form's answers: a cron a preset writes as that preset, any other as Custom. Only a manual or
 * upstream target: the menu doesn't offer editing a connecting one. The fields of the kind it isn't keep the new
 * schedule's, so switching kinds starts from them.
 */
function getValues(schedule: Schedule): FormInput {
    const { trigger, target, failureStrategy } = schedule

    const values: FormInput = {
        ...NEW_SCHEDULE,
        targetType:    target.type as TargetType,
        targetRids:    target.resourceRids,
        forceBuild:    schedule.forceBuild,
        onJobFailure:  failureStrategy.onJobFailure,
        jobRetryCount: String(failureStrategy.jobRetryCount) as FormInput['jobRetryCount'],
        name:          schedule.name,
        description:   schedule.description ?? '',
        parentRid:     schedule.parentRid,
    }

    if (trigger.type === 'event')
        return {
            ...values,
            triggerType:        'event',
            event:              trigger.event,
            triggerDatasetRids: trigger.datasetRids,
        }

    const preset = getPreset(trigger.cron)

    return {
        ...values,
        triggerType: 'time',
        repeat:      preset ?? CUSTOM,
        cron:        preset ? '' : trigger.cron,
        timeZone:    trigger.timeZone,
    }
}

// The form's answers as what creating sets and editing replaces: the trigger its kind's fields, the preset its cron.
function getDefinition(values: FormOutput): Forge.API.Schedule.Replace.Request {
    return {
        trigger: getTrigger(values),
        target: {
            type:         values.targetType,
            resourceRids: values.targetRids,
        },
        forceBuild:      values.forceBuild,
        failureStrategy: {
            onJobFailure:  values.onJobFailure,
            jobRetryCount: Number(values.jobRetryCount),
        },
    }
}

function getTrigger(values: FormOutput): Schedule.Trigger {
    if (values.triggerType === 'event') {
        return {
            type:        'event',
            event:       values.event,
            datasetRids: values.triggerDatasetRids,
        }
    }

    const cron = values.repeat === CUSTOM ? values.cron : SCHEDULE_PRESETS[values.repeat].cron

    return {
        type:     'time',
        cron,
        timeZone: values.timeZone,
    }
}

interface StepProps {
    form: ScheduleForm
}

/** At set times — a preset or a cron, in a time zone — or when datasets are updated or built. */
function TriggerStep({ form }: StepProps) {
    const triggerType = form.watch('triggerType')
    const repeat = form.watch('repeat')

    return (
        <>
            <Form.Field control={form.control} name='triggerType' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Fires</Form.Label>
                    <ChoiceList value={field.value} choices={TRIGGER_CHOICES} onChange={field.onChange} />
                </Form.Item>
            )} />

            {triggerType === 'time' && (
                <>
                    <div className='grid grid-cols-2 gap-3'>
                        <Form.Field control={form.control} name='repeat' render={({ field }) => (
                            <Form.Item>
                                <Form.Label>Repeats</Form.Label>
                                <Select.Root value={field.value} onValueChange={field.onChange}>
                                    <Form.Control>
                                        <Select.Trigger size='default'>
                                            <Select.Value />
                                        </Select.Trigger>
                                    </Form.Control>
                                    <Select.Content>
                                        {Object.entries(SCHEDULE_PRESETS).map(([id, preset]) => (
                                            <Select.Item key={id} value={id}>{preset.label}</Select.Item>
                                        ))}
                                        <Select.Item value={CUSTOM}>Custom…</Select.Item>
                                    </Select.Content>
                                </Select.Root>
                                <Form.Message />
                            </Form.Item>
                        )} />

                        <Form.Field control={form.control} name='timeZone' render={({ field }) => (
                            <Form.Item>
                                <Form.Label help='Its times are this zone’s clock time, so “every day at 03:00” stays 03:00 when the clocks change.'>Time zone</Form.Label>
                                <Select.Root value={field.value} onValueChange={field.onChange}>
                                    <Form.Control>
                                        <Select.Trigger size='default'>
                                            <Select.Value />
                                        </Select.Trigger>
                                    </Form.Control>
                                    <Select.Content>
                                        {TIME_ZONES.map(zone => (
                                            <Select.Item key={zone} value={zone}>{zone}</Select.Item>
                                        ))}
                                    </Select.Content>
                                </Select.Root>
                                <Form.Message />
                            </Form.Item>
                        )} />
                    </div>

                    {repeat === CUSTOM && (
                        <Form.Field control={form.control} name='cron' render={({ field }) => (
                            <Form.Item>
                                <Form.Label help='Five fields, as cron writes them: minute, hour, day of the month, month and day of the week. “0 */4 * * *” is every 4 hours; “15 2 * * 0” is Sundays at 02:15.'>Cron</Form.Label>
                                <Form.Control>
                                    <Input {...field} placeholder='0 3 * * *' className='font-mono' autoFocus />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )} />
                    )}
                </>
            )}

            {triggerType === 'event' && (
                <>
                    <Form.Field control={form.control} name='event' render={({ field }) => (
                        <Form.Item>
                            <Form.Label help='Updated: a new version on main, whoever wrote it — a build, a sync or an upload. Built: a job that writes it succeeded, with or without new data.'>When a dataset is</Form.Label>
                            <Select.Root value={field.value} onValueChange={field.onChange}>
                                <Form.Control>
                                    <Select.Trigger size='default' className='w-48'>
                                        <Select.Value />
                                    </Select.Trigger>
                                </Form.Control>
                                <Select.Content>
                                    {Object.entries(SCHEDULE_EVENTS).map(([event, label]) => (
                                        <Select.Item key={event} value={event}>{label}</Select.Item>
                                    ))}
                                </Select.Content>
                            </Select.Root>
                            <Form.Message />
                        </Form.Item>
                    )} />

                    <Form.Field control={form.control} name='triggerDatasetRids' render={({ field }) => (
                        <Form.Item>
                            <Form.Label help='It fires when any one of them is updated or built.'>Datasets</Form.Label>
                            <ResourceListInput
                                value={field.value as Library.Resource.Rid[]}
                                onChange={rids => {
                                    field.onChange(rids)
                                    form.clearErrors('triggerDatasetRids')
                                }}
                                accept='dataset'
                                addLabel='Add dataset'
                            />
                            <Form.Message />
                        </Form.Item>
                    )} />
                </>
            )}
        </>
    )
}

/** The datasets each build builds and how far up it reaches; then the build's options. */
function TargetStep({ form }: StepProps) {
    return (
        <>
            <Form.Field control={form.control} name='targetRids' render={({ field }) => (
                <Form.Item>
                    <Form.Label help='Each build runs the recipes that write these. A dataset with no recipe, uploaded or synced by hand, can’t be built.'>Datasets to build</Form.Label>
                    <ResourceListInput value={field.value as Library.Resource.Rid[]} onChange={field.onChange} accept='dataset' addLabel='Add dataset' />
                    <Form.Message />
                </Form.Item>
            )} />

            <Form.Field control={form.control} name='targetType' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Builds</Form.Label>
                    <ChoiceList value={field.value} choices={TARGET_CHOICES} onChange={field.onChange} />
                </Form.Item>
            )} />

            <div className='grid grid-cols-2 gap-3'>
                <Form.Field control={form.control} name='onJobFailure' render={({ field }) => (
                    <Form.Item>
                        <Form.Label help='Only what depends on it: independent jobs run on, and the build fails once they’re done. The whole build: everything stops at once.'>When a job fails</Form.Label>
                        <Select.Root value={field.value} onValueChange={field.onChange}>
                            <Form.Control>
                                <Select.Trigger size='default'>
                                    <Select.Value />
                                </Select.Trigger>
                            </Form.Control>
                            <Select.Content>
                                {Object.entries(FAILURES).map(([failure, label]) => (
                                    <Select.Item key={failure} value={failure}>{label}</Select.Item>
                                ))}
                            </Select.Content>
                        </Select.Root>
                        <Form.Message />
                    </Form.Item>
                )} />

                <Form.Field control={form.control} name='jobRetryCount' render={({ field }) => (
                    <Form.Item>
                        <Form.Label help='How many more times a failed job runs before it counts as failed.'>Retries</Form.Label>
                        <Select.Root value={field.value} onValueChange={field.onChange}>
                            <Form.Control>
                                <Select.Trigger size='default'>
                                    <Select.Value />
                                </Select.Trigger>
                            </Form.Control>
                            <Select.Content>
                                {RETRIES.map(count => (
                                    <Select.Item key={count} value={count}>{getRetriesLabel(count)}</Select.Item>
                                ))}
                            </Select.Content>
                        </Select.Root>
                        <Form.Message />
                    </Form.Item>
                )} />
            </div>

            <Form.Field control={form.control} name='forceBuild' render={({ field }) => (
                <Form.Item className='flex items-center gap-2'>
                    <Form.Control>
                        <Checkbox checked={field.value} onCheckedChange={checked => field.onChange(checked === true)} />
                    </Form.Control>
                    <Form.Label className='cursor-pointer font-normal' help='Forge builds only what’s out of date. A sync’s source can change without Forge seeing it: force those, so they always run.'>Build even if up to date</Form.Label>
                </Form.Item>
            )} />
        </>
    )
}

/** Its name, what it's for, and its folder. */
function LocationStep({ form }: StepProps) {
    return (
        <>
            <Form.Field control={form.control} name='name' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Name</Form.Label>
                    <Form.Control>
                        <Input {...field} placeholder='Nightly refresh' autoFocus />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />

            <Form.Field control={form.control} name='description' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Description</Form.Label>
                    <Form.Control>
                        <Textarea {...field} value={field.value ?? ''} placeholder='Optional' />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />

            <Form.Field control={form.control} name='parentRid' render={({ field }) => (
                <Form.Item>
                    <Form.Label help='The project or folder in the Library where it’s kept, beside the datasets it builds.'>Location</Form.Label>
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
        </>
    )
}

function getRetriesLabel(count: (typeof RETRIES)[number]): string {
    if (count === '0')
        return 'No retries'

    return count === '1' ? '1 retry' : `${count} retries`
}
