import { ago, dateTime } from '@/utils/format'

interface Props {
    value:     Date | null
    // `6 days ago`, for a narrow column: the date itself shows on hover.
    relative?: boolean
}

/** A date and time as people read it, in a `<time>` machines can read too; a dash when there's none. */
export function DateTime({ value, relative = false }: Props) {
    if (!value)
        return dateTime(null)

    return (
        <time dateTime={value.toISOString()} title={relative ? dateTime(value) : undefined}>
            {relative ? ago(value) : dateTime(value)}
        </time>
    )
}
