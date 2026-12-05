import { useNavigate } from '@tanstack/react-router'
import type { Forge, Library } from '@quarry/shared/domain'
import { BuildStatus } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { ResourceLink } from '@/components/ResourceLink'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'

interface BuildTableProps {
    builds: Forge.Build[]
}

/** Builds, newest first: each row opens the build's page, its jobs live (and when it finished). */
export function BuildTable({ builds }: BuildTableProps) {
    const navigate = useNavigate()

    return (
        <ListView.Root onCard>
            <ListView.Header>
                <ListView.Column className='w-32'>Status</ListView.Column>
                <ListView.Column>Builds</ListView.Column>
                <ListView.Column className='w-24'>Branch</ListView.Column>
                <ListView.Column className='w-44'>Started</ListView.Column>
            </ListView.Header>
            <ListView.Body>
                {builds.map(build => (
                    <ListView.Row key={build.rid} onClick={() => void navigate({ to: '/forge/builds/$rid', params: { rid: build.rid } })}>
                        <ListView.Cell>
                            <BuildStatus status={build.status} />
                        </ListView.Cell>
                        <ListView.Cell>
                            <div className='flex gap-x-3'>
                                {build.target.resourceRids.map(rid => <TargetResource key={rid} rid={rid} />)}
                            </div>
                        </ListView.Cell>
                        <ListView.Cell secondary>{build.branch}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={build.createdAt} /></ListView.Cell>
                    </ListView.Row>
                ))}
            </ListView.Body>
        </ListView.Root>
    )
}

interface TargetResourceProps {
    rid: Library.Resource.Rid
}

/**
 * A target by name, linking to it — its library path is fetched once and cached. In a clickable row, following it
 * doesn't also open the row.
 */
export function TargetResource({ rid }: TargetResourceProps) {
    const [resource] = LibrarySDK.useWith(
        state => state.resources[rid],
        query => [query.path(rid)],
    )

    if (!resource)
        return <span className='text-slate-500'>…</span>

    return (
        <span onClick={event => event.stopPropagation()}>
            <ResourceLink resource={resource} />
        </span>
    )
}
