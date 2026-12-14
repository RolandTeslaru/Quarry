import type { Mediaset } from '@quarry/shared/domain'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Copyable } from '@/components/Copyable'
import { DateTime } from '@/components/DateTime'
import { Detail, Details } from '@/components/Details'
import { ResourceLocation } from '@/components/ResourceLocation'
import { fileSize, number } from '@/utils/format'

interface Props {
    mediaset: Mediaset
    version:  Mediaset.Version
}



export function MediasetAbout({ mediaset, version }: Props) {

    const total = version.items.reduce((bytes, item) => bytes + item.bytes, 0)

    return (
        <Tabs.Root defaultValue='about' className='gap-0'>
            <Tabs.List variant='underline' className='h-10 shrink-0 border-b px-3' aria-label='Mediaset details'>
                <Tabs.Trigger value='about'>About</Tabs.Trigger>
                <Tabs.Trigger value='schema'>Schema</Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value='about' className='flex flex-col gap-5 p-5'>
                <div className='flex flex-col gap-2'>
                    <h2 className='type-section-title break-words'>{mediaset.name}</h2>
                    {mediaset.description && <p className='type-body break-words'>{mediaset.description}</p>}
                </div>

                <Details>
                    <Detail label='Updated'><DateTime value={mediaset.updatedAt} /></Detail>
                    <Detail label='Created'><DateTime value={mediaset.createdAt} /></Detail>
                    <Detail label='Location'><ResourceLocation rid={mediaset.rid} /></Detail>
                    <Detail label='Type'>Mediaset</Detail>
                    <Detail label='Items'>{number(version.items.length)}</Detail>
                    <Detail label='Total size'>{fileSize(total)}</Detail>
                    <Detail label='Branch'>{version.branch}</Detail>
                    <Detail label='Version'>{number(version.sequence)}</Detail>
                    <Detail label='RID'><Copyable value={mediaset.rid} what='Mediaset RID' /></Detail>
                </Details>
            </Tabs.Content>

            <Tabs.Content value='schema' className='flex flex-col gap-4 p-5'>
                <Details>
                    <Detail label='Media type'><span className='capitalize'>{mediaset.schemaType}</span></Detail>
                    <Detail label='Format'>{mediaset.primaryFormat?.toUpperCase() ?? 'Any file'}</Detail>
                </Details>
                <p className='type-secondary'>The schema applies to every version of this mediaset.</p>
            </Tabs.Content>
        </Tabs.Root>
    )
}
