import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { Forge } from '@quarry/shared/domain'
import { BUILD_STATUSES } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { DataListView } from '@/components/DataListView'

type Status = Forge.Build.Status

interface Props {
    value:    Status[]
    onChange: (statuses: Status[]) => void
}



/** Narrows builds to some statuses: `Status: Failed, Canceled`, or any. */
export function BuildStatusFilter({ value, onChange }: Props) {

    const labels = value.map(status => BUILD_STATUSES[status].label)

    function toggle(status: Status) {
        const next = value.includes(status)
            ? value.filter(chosen => chosen !== status)
            : [...value, status]

        onChange(next)
    }

    return (
        <DataListView.Filter label='Status' active={value.length > 0} onClear={() => onChange([])}>
            <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                    <DataListView.FilterButton label='Status'>{labels.join(', ')}</DataListView.FilterButton>
                </DropdownMenu.Trigger>

                <DropdownMenu.Content align='start' className='w-44'>
                    {Forge.Build.Status.options.map(status => (
                        <DropdownMenu.CheckboxItem
                            key={status}
                            checked={value.includes(status)}
                            onCheckedChange={() => toggle(status)}
                            // Stays open, to choose several.
                            onSelect={event => event.preventDefault()}
                        >
                            <Icon name={BUILD_STATUSES[status].icon} />
                            {BUILD_STATUSES[status].label}
                        </DropdownMenu.CheckboxItem>
                    ))}
                </DropdownMenu.Content>
            </DropdownMenu.Root>
        </DataListView.Filter>
    )
}
