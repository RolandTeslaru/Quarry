import classNames from 'classnames'
import { cva } from 'class-variance-authority'
import React from 'react'

// The text roles (docs/design/typography.md §3): body for content, secondary for what describes it.
const textVairants = cva('', {
    variants: {
        variant: {
            default: 'type-body',
            secondary: 'type-secondary',
        },
    },
    defaultVariants: {
        variant: 'default',
    },
})

interface TextProps extends React.HTMLAttributes<HTMLParagraphElement> {
    variant?: 'default' | 'secondary'
    vCenter?: boolean
}

export const Text: React.FC<TextProps> = ({ children, className, variant, vCenter = false, ...rest }) => {
    return (
        <p className={classNames(textVairants({ variant }), { 'h-auto my-auto': vCenter }, className)} {...rest}>
            {children}
        </p>
    )
}

export const BooleanText = ({ value, affirmative }: { value: boolean; affirmative?: boolean }) => {
    let text = value ? 'true' : 'false'

    if (affirmative) {
        text = value ? 'YES' : 'NO'
    }

    return <p className={`${value ? 'text-green-400' : 'text-red-500'} font-mono text-xs font-bold`}>{text}</p>
}
