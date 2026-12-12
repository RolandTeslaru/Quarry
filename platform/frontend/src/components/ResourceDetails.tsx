import type { Library } from '@quarry/shared/domain'
import { Copyable } from './Copyable'
import { DateTime } from './DateTime'
import { Detail, Details } from './Details'

interface Props {
    resource: Library.Resource.Base
}



export function ResourceDetails({ resource }: Props) {
    return (
        <section className='flex flex-col gap-4 p-5'>
            <h2 className='type-section-title'>Details</h2>

            <Details>
                <Detail label='Name'>
                    <span className='break-words'>{resource.name}</span>
                </Detail>

                <Detail label='Created'>
                    <DateTime value={resource.createdAt} />
                </Detail>

                <Detail label='Last updated'>
                    <DateTime value={resource.updatedAt} />
                </Detail>

                <Detail label='RID'>
                    <Copyable value={resource.rid} what='RID' />
                </Detail>
            </Details>
        </section>
    )
}
