import { Link } from '@tanstack/react-router'
import { Table } from '@quarry/standard-ui/foundations/table'
import type { Forge, Library } from '@quarry/shared/domain'
import { BuildStatus } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { ResourceLink } from '@/components/ResourceLink'
import { DateTime } from '@/components/DateTime'

interface BuildTableProps {
    builds: Forge.Build[]
}

export function BuildTable({ builds }: BuildTableProps) {
    return (
        <Table.Root>
            <Table.Header>
                <Table.Row>
                    <Table.Head>Status</Table.Head>
                    <Table.Head>Builds</Table.Head>
                    <Table.Head>Branch</Table.Head>
                    <Table.Head>Started</Table.Head>
                    <Table.Head>Finished</Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {builds.map(build => (
                    <Table.Row key={build.rid}>
                        <Table.Cell>
                            <BuildStatus status={build.status} />
                        </Table.Cell>
                        <Table.Cell>
                            <div className='flex flex-wrap gap-x-3 gap-y-1'>
                                {build.target.resourceRids.map(rid => <TargetResource key={rid} rid={rid} />)}
                            </div>
                        </Table.Cell>
                        <Table.Cell>{build.branch}</Table.Cell>
                        <Table.Cell className='whitespace-nowrap'>
                            {/* The build's page: its jobs, live. */}
                            <Link to='/forge/builds/$rid' params={{ rid: build.rid }} className='text-primary hover:underline'>
                                <DateTime value={build.createdAt} />
                            </Link>
                        </Table.Cell>
                        <Table.Cell className='whitespace-nowrap'><DateTime value={build.finishedAt} /></Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
    )
}

interface TargetResourceProps {
    rid: Library.Resource.Rid
}

/** A target by name, linking to it — its library path is fetched once and cached. */
export function TargetResource({ rid }: TargetResourceProps) {
    const [resource] = LibrarySDK.useWith(
        state => state.resources[rid],
        query => [query.path(rid)],
    )

    if (!resource)
        return <span className='text-slate-500'>…</span>

    return <ResourceLink resource={resource} />
}
