import type { ComponentProps } from 'react'
import { RadioGroup, RadioGroupItem } from '@quarry/standard-ui/foundations/radio-group'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'

export interface Choice {
    icon:        IconName
    title:       string
    description: string
}

type Props<Value extends string> = Omit<ComponentProps<typeof RadioGroup>, 'value' | 'onValueChange' | 'onChange'> & {
    value:    Value
    choices:  Record<Value, Choice>
    onChange: (value: Value) => void
}

/**
 * One of a few choices, each with its icon, title and what it means: one bordered list, a radio per row. The rest of
 * its props go to the radio group, so a form's control can label it.
 */
export function ChoiceList<Value extends string>({ value, choices, onChange, className, ...props }: Props<Value>) {
    return (
        <RadioGroup
            value={value}
            onValueChange={next => onChange(next as Value)}
            className={cn('surface gap-0 overflow-hidden rounded-lg border', className)}
            {...props}
        >
            {(Object.keys(choices) as Value[]).map(choice => (
                <label
                    key={choice}
                    className={cn(
                        'flex cursor-pointer items-start gap-3 border-b border-b-secondary px-3 py-2.5 last:border-b-0',
                        value === choice ? 'bg-accent' : 'hover:bg-muted',
                    )}
                >
                    <RadioGroupItem value={choice} className='mt-0.5' />

                    <Icon name={choices[choice].icon} size={16} className='mt-px shrink-0 text-muted-foreground' />

                    <span className='flex min-w-0 flex-col gap-0.5'>
                        <span className='text-sm font-medium text-foreground'>{choices[choice].title}</span>
                        <span className='text-xs text-muted-foreground'>{choices[choice].description}</span>
                    </span>
                </label>
            ))}
        </RadioGroup>
    )
}
