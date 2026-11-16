import { dateTime } from '@/utils/format'

interface Props {
    value: Date | null
}

/** A date and time as people read it, in a `<time>` machines can read too; a dash when there's none. */
export function DateTime({ value }: Props) {
    if (!value)
        return dateTime(null)

    return <time dateTime={value.toISOString()}>{dateTime(value)}</time>
}
