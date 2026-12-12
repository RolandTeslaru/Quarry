import { useNavigate } from '@tanstack/react-router'
import type { Library } from '@quarry/shared/domain'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { DateTime } from './DateTime'
import { ListView } from './ListView'
import { ResourceIcon } from './ResourceIcon'

interface Props {
    resources: Library.Resource.Base[]
}



export function ResourceTable({ resources }: Props) {

    const navigate = useNavigate()

    return (
        <ListView.Root onCard>
            <ListView.Header>
                <ListView.Column>Name</ListView.Column>
                <ListView.Column className='w-56'>Last updated</ListView.Column>
            </ListView.Header>

            <ListView.Body>
                {resources.map(resource => (
                    <ListView.Row
                        key={resource.rid}
                        onClick={() => void navigate(resourceRoute(resource.type, resource.rid))}
                    >
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ResourceIcon type={resource.type} size='sm' />
                                <span className='truncate'>{resource.name}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>
                            <DateTime value={resource.updatedAt} />
                        </ListView.Cell>
                    </ListView.Row>
                ))}
            </ListView.Body>
        </ListView.Root>
    )
}
