'use client'

import * as React from 'react'
import * as LabelPrimitive from '@radix-ui/react-label'
import { Slot } from '@radix-ui/react-slot'
import {
    Controller,
    FormProvider,
    useFormContext,
    useFormState,
    type ControllerProps,
    type FieldPath,
    type FieldValues,
} from 'react-hook-form'
import { cn } from '../utils/cn'
import { HelpTip } from './helpTip'

export const Root = FormProvider

type FormFieldContextValue<
    TFieldValues extends FieldValues = FieldValues,
    TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> = {
    name: TName
}

const FormFieldContext = React.createContext<FormFieldContextValue | undefined>(undefined)

// TTransformedValues: what the form submits once its resolver has run, when that differs from what's typed in.
const Field = <
    TFieldValues extends FieldValues = FieldValues,
    TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
    TTransformedValues = TFieldValues,
>({
    ...props
}: ControllerProps<TFieldValues, TName, TTransformedValues>) => {
    return (
        <FormFieldContext.Provider value={{ name: props.name }}>
            <Controller {...props} />
        </FormFieldContext.Provider>
    )
}

export const useFormField = () => {
    const fieldContext = React.useContext(FormFieldContext)
    const itemContext = React.useContext(FormItemContext)
    const { getFieldState } = useFormContext()

    if (!fieldContext || !itemContext) {
        throw new Error('useFormField requires Form.Field and Form.Item')
    }

    const formState = useFormState({ name: fieldContext.name })
    const fieldState = getFieldState(fieldContext.name, formState)

    const { id } = itemContext

    return {
        id,
        name: fieldContext.name,
        formItemId: `${id}-form-item`,
        formDescriptionId: `${id}-form-item-description`,
        formMessageId: `${id}-form-item-message`,
        ...fieldState,
    }
}

type FormItemContextValue = {
    id: string
}

const FormItemContext = React.createContext<FormItemContextValue | undefined>(undefined)

export function Item({ className, ...props }: React.ComponentProps<'div'>) {
    const id = React.useId()

    return (
        <FormItemContext.Provider value={{ id }}>
            <div data-slot='form-item' className={cn('grid gap-2', className)} {...props} />
        </FormItemContext.Provider>
    )
}

type LabelProps = React.ComponentProps<typeof LabelPrimitive.Root> & {
    /** What the field is, for a newcomer: a "?" beside the label shows it. */
    help?: React.ReactNode
}

export function Label({ className, help, ...props }: LabelProps) {
    const { error, formItemId } = useFormField()

    // The label role (docs/design/typography.md §3): as large and as dark as the value it names.
    const label = (
        <LabelPrimitive.Root
            data-slot='form-label'
            data-error={!!error}
            className={cn('type-label peer-disabled:cursor-not-allowed peer-disabled:opacity-70 data-[error=true]:text-destructive', className)}
            htmlFor={formItemId}
            {...props}
        />
    )

    if (!help)
        return label

    // Beside the label, not in it: clicking the "?" mustn't focus the field.
    return (
        <span className='flex items-center gap-1'>
            {label}
            <HelpTip label={`About ${typeof props.children === 'string' ? props.children.toLowerCase() : 'this field'}`}>{help}</HelpTip>
        </span>
    )
}

export function Control({ ...props }: React.ComponentProps<typeof Slot>) {
    const { error, formItemId, formDescriptionId, formMessageId } = useFormField()

    return (
        <Slot
            data-slot='form-control'
            id={formItemId}
            aria-describedby={!error ? `${formDescriptionId}` : `${formDescriptionId} ${formMessageId}`}
            aria-invalid={!!error}
            {...props}
        />
    )
}

export function Description({ className, ...props }: React.ComponentProps<'p'>) {
    const { formDescriptionId } = useFormField()

    return (
        <p
            data-slot='form-description'
            id={formDescriptionId}
            className={cn('type-secondary', className)}
            {...props}
        />
    )
}

export function Message({ className, ...props }: React.ComponentProps<'p'>) {
    const { error, formMessageId } = useFormField()
    const body = error ? String(error?.message ?? '') : props.children

    if (!body) {
        return null
    }

    return (
        <p
            data-slot='form-message'
            id={formMessageId}
            className={cn('type-secondary text-destructive', className)}
            {...props}
        >
            {body}
        </p>
    )
}

export const Form = {
    Root,
    Field,
    Item,
    Label,
    Control,
    Description,
    Message,
}
