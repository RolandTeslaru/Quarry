import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { useEffect, type ReactNode } from 'react'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Card } from '@quarry/standard-ui/foundations/card'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Table } from '@quarry/standard-ui/foundations/table'
import { Forge, Foundations, Identity, type Library } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { BuildStatus } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { JobStatus, JobStatusIcon } from '@/SDKs/ForgeSDK/ui/JobStatus'
import { JobTimeline } from '@/SDKs/ForgeSDK/ui/JobTimeline'
import { getRetriesLabel, ON_JOB_FAILURE_LABELS, TARGET_SCOPE_LABELS } from '@/SDKs/ForgeSDK/ui/buildOptions'
import { IdentitySDK } from '@/SDKs/IdentitySDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { Copyable } from '@/components/Copyable'
import { DateTime } from '@/components/DateTime'
import { Detail, Details } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceLink } from '@/components/ResourceLink'
import { ago, dateTime, duration } from '@/utils/format'
import { useNow } from '@/hooks/useNow'
import { orNotFound } from '@/utils/loader'
import { forgeApp } from '../definition'

interface BuildSearch {
    job?: Forge.Job.Rid
}

export const Route = createFileRoute('/_shell/forge/builds/$rid')({
    validateSearch: (search: Record<string, unknown>): BuildSearch => {
        const job = Forge.Job.Rid.safeParse(search.job)

        return job.success ? { job: job.data } : {}
    },
    params: {
        parse: params => {
            const parsed = Forge.Build.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // One the user can't see is a 404: the route's not-found.
    loader: ({ params }) => orNotFound(ForgeSDK.fetch(ForgeSDK.query.build(params.rid))),
    component: BuildRoute,
})

/** A build's page: its overview and its jobs, in the order they run, in the sidebar; the chosen one, live, in the content. */
function BuildRoute() {
    const { rid } = Route.useParams()
    const search = Route.useSearch()

    const [jobs, [buildRequest]] = ForgeSDK.useWith(
        state => state.buildJobs[rid] ?? {},
        query => [query.build(rid)],
    )

    // Read by the loader.
    const { build, recipes } = buildRequest.data!

    useEffect(() => ForgeSDK.actions.build.follow(rid), [rid])

    const ordered = getJobsInOrder(build, jobs)
    // None chosen: the build's overview.
    const selected = search.job ? jobs[search.job] : undefined

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={forgeApp.glyph} />
                    <App.Nav.Rows>
                        <App.Nav.Breadcrumbs>
                            <Breadcrumb.Item>
                                <Breadcrumb.Link asChild>
                                    <Link to='/forge'>Forge</Link>
                                </Breadcrumb.Link>
                            </Breadcrumb.Item>
                            <Breadcrumb.Separator />
                            <Breadcrumb.Item>
                                <App.Nav.Title>
                                    Build of <ResourceNames rids={build.target.resourceRids} />
                                </App.Nav.Title>
                            </Breadcrumb.Item>
                        </App.Nav.Breadcrumbs>
                    </App.Nav.Rows>
                </App.Nav.Start>
            </App.Nav>

            <App.LeftSidebar className='w-72'>
                <Sidebar build={build} jobs={ordered} recipes={recipes} selected={selected} />
            </App.LeftSidebar>

            <App.Content>
                <div className='mx-auto flex w-full max-w-225 flex-col gap-5 px-6 pt-4 pb-6'>
                    {selected
                        ? <JobPage build={build} job={selected} recipe={recipes[selected.recipeRid]} />
                        : <BuildOverview build={build} jobs={ordered} recipes={recipes} />}
                </div>
            </App.Content>
        </App.Overlay>
    )
}

type Recipes = Forge.API.GetBuild.Response['recipes']

interface SidebarProps {
    build:    Forge.Build
    jobs:     Forge.Job[]
    recipes:  Recipes
    selected: Forge.Job | undefined
}

/** Back to the builds, the build itself, its overview and its jobs in run order, and when it started. */
function Sidebar({ build, jobs, recipes, selected }: SidebarProps) {
    return (
        <div className='flex min-h-full flex-col'>
            <Link to='/forge' className='flex items-center gap-1.5 px-3 pt-3 pb-2 type-secondary hover:text-foreground'>
                <Icon name='arrow-left' size={12} />
                Builds
            </Link>

            <div className='flex flex-col items-start gap-1.5 px-3 pb-3'>
                <h2 className='type-label font-semibold'>Build on {build.branch}</h2>
                <BuildStatus status={build.status} />
            </div>

            <nav aria-label='Build' className='flex flex-col gap-0.5 border-t p-2'>
                <Link
                    to='.'
                    search={{}}
                    aria-current={selected ? undefined : 'page'}
                    className={cn(
                        'flex h-8 items-center gap-2 rounded-sm px-2 type-label hover:bg-muted',
                        !selected && 'bg-primary/10 font-medium text-primary hover:bg-primary/10',
                    )}
                >
                    <Icon name='home' size={14} className={selected ? 'text-muted-foreground' : 'text-primary'} />
                    Overview
                </Link>

                {jobs.length > 0 && <span className='px-2 pt-3 pb-1 type-secondary'>Jobs</span>}

                {jobs.map(job => (
                    <JobLink key={job.rid} job={job} recipe={recipes[job.recipeRid]} active={job.rid === selected?.rid} />
                ))}
            </nav>

            <p className='mt-auto border-t px-3 py-2.5 type-secondary' title={dateTime(build.createdAt)}>
                Started {ago(build.createdAt)}
            </p>
        </div>
    )
}

interface JobLinkProps {
    job:     Forge.Job
    recipe:  Forge.Recipe | undefined
    active:  boolean
}

/** A job, by what it writes, with how it's going: the chosen one tinted. */
function JobLink({ job, recipe, active }: JobLinkProps) {
    return (
        <Link
            to='.'
            search={{ job: job.rid }}
            aria-current={active ? 'page' : undefined}
            className={cn(
                'flex h-8 items-center gap-2 rounded-sm px-2 type-label hover:bg-muted',
                active && 'bg-primary/10 font-medium text-primary hover:bg-primary/10',
            )}
        >
            <JobStatusIcon status={job.status} />
            <span className='min-w-0 flex-1 truncate'>
                <JobName recipe={recipe} />
            </span>
            {job.startedAt && (
                <span className='type-secondary'><JobDuration job={job} /></span>
            )}
        </Link>
    )
}

interface BuildOverviewProps {
    build:   Forge.Build
    jobs:    Forge.Job[]
    recipes: Recipes
}

/** The build: who started it and how, when, what it builds and with which options; then its jobs. */
function BuildOverview({ build, jobs, recipes }: BuildOverviewProps) {
    const { target, failureStrategy } = build

    return (
        <>
            <header className='flex items-center justify-between gap-4 pt-2'>
                <div className='flex min-w-0 flex-col'>
                    <h1 className='truncate type-page-title'>Build of <ResourceNames rids={target.resourceRids} /></h1>
                    <span className='type-secondary'>{jobs.length === 1 ? '1 job' : `${jobs.length} jobs`} · on {build.branch}</span>
                </div>
                <BuildStatus status={build.status} />
            </header>

            <Section title='Details'>
                <Details className='grid-cols-[9rem_1fr] p-4'>
                    <Detail label='Started by'><StartedBy build={build} /></Detail>
                    <Detail label='Started'><DateTime value={build.createdAt} /></Detail>
                    <Detail label='Finished'><DateTime value={build.finishedAt} /></Detail>
                    <Detail label='Duration'><Duration from={build.createdAt} to={build.finishedAt} /></Detail>
                    <Detail label='Builds'>
                        <div className='flex flex-col gap-1'>
                            <ResourceLinks rids={target.resourceRids} />
                            <span className='type-secondary'>{TARGET_SCOPE_LABELS[target.type]}</span>
                        </div>
                    </Detail>
                    {target.type === 'connecting' && (
                        <Detail label='From'><ResourceLinks rids={target.inputRids} /></Detail>
                    )}
                    <Detail label='Branch'>
                        {build.branch}
                        {build.fallbackBranches.length > 0 && (
                            <span className='type-secondary'> · falls back to {build.fallbackBranches.join(', ')}</span>
                        )}
                    </Detail>
                    <Detail label='Up to date'>{build.forceBuild ? 'Built again (forced)' : 'Skipped: only what was out of date'}</Detail>
                    <Detail label='When a job fails'>{ON_JOB_FAILURE_LABELS[failureStrategy.onJobFailure]}</Detail>
                    <Detail label='Retries'>{getRetriesLabel(failureStrategy.jobRetryCount)}</Detail>
                    <Detail label='RID'><Copyable value={build.rid} what='RID' /></Detail>
                </Details>
            </Section>

            <Section title='Jobs'>
                {jobs.length === 0
                    ? <p className='p-4 type-secondary'>Nothing was out of date: this build ran no jobs.</p>
                    : <JobTable jobs={jobs} recipes={recipes} />}
            </Section>
        </>
    )
}

// Holocron's account isn't a member the users list has: its builds index object types.
const ACCOUNT_NAMES: Partial<Record<Identity.User.Rid, string>> = {
    [Identity.InternalUser.Holocron.RID]: 'Holocron (indexing)',
}

/**
 * Who it runs as: the user who started it, or the system. A schedule's build runs as the schedule's owner, its
 * creator: then the schedule is named too.
 */
function StartedBy({ build }: { build: Forge.Build }) {
    const [, [usersRequest]] = IdentitySDK.useWith(() => null, query => [query.users])

    const name = getStarterName(build.createdBy, usersRequest.data, usersRequest.isPending)

    return (
        <span>
            {name}
            {build.scheduleRid && (
                <span className='type-secondary'> · through <ScheduleName rid={build.scheduleRid} /></span>
            )}
        </span>
    )
}

function getStarterName(
    userRid: Identity.User.Rid | null,
    users:   Record<Identity.User.Rid, { displayName: string }> | undefined,
    pending: boolean,
): string {
    if (!userRid)
        return 'The system'

    const name = users?.[userRid]?.displayName ?? ACCOUNT_NAMES[userRid]

    if (name)
        return name

    return pending ? '…' : 'Someone you can’t see'
}

/** A schedule by name, opening its editor; one that's gone since, as a schedule. */
function ScheduleName({ rid }: { rid: Forge.Schedule.Rid }) {
    const [, [scheduleRequest]] = ForgeSDK.useWith(() => null, query => [query.schedule(rid)])

    const schedule = scheduleRequest.data

    if (!schedule)
        return 'a schedule'

    return (
        <button
            type='button'
            className='cursor-pointer text-primary hover:underline'
            onClick={() => ForgeSDK.dialogs.schedule.openEdit(schedule)}
        >
            {schedule.name}
        </button>
    )
}

interface JobTableProps {
    jobs:    Forge.Job[]
    recipes: Recipes
}

/** Its jobs in run order: how each went, what it writes, when it started and how long it took. */
function JobTable({ jobs, recipes }: JobTableProps) {
    return (
        <Table.Root>
            <Table.Header>
                <Table.Row>
                    <Table.Head className='pl-4'>Job</Table.Head>
                    <Table.Head>Status</Table.Head>
                    <Table.Head>Started</Table.Head>
                    <Table.Head>Duration</Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {jobs.map(job => (
                    <Table.Row key={job.rid}>
                        <Table.Cell className='pl-4'>
                            <Link to='.' search={{ job: job.rid }} className='text-primary hover:underline'>
                                <JobName recipe={recipes[job.recipeRid]} />
                            </Link>
                        </Table.Cell>
                        <Table.Cell><JobStatus status={job.status} /></Table.Cell>
                        <Table.Cell className='whitespace-nowrap'><DateTime value={job.startedAt} /></Table.Cell>
                        <Table.Cell>{job.startedAt ? <JobDuration job={job} /> : '—'}</Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
    )
}

/** From a start: to its end, or to now, every second, while it's going. */
function Duration({ from, to }: { from: Date; to: Date | null }) {
    const now = useNow(!to)
    const end = to?.getTime() ?? now

    return duration(end - from.getTime())
}

interface JobPageProps {
    build:  Forge.Build
    job:    Forge.Job
    recipe: Forge.Recipe | undefined
}

/** One job: how it's going, its phases over time, why it failed, and what it read and wrote. */
function JobPage({ build, job, recipe }: JobPageProps) {
    return (
        <>
            <header className='flex items-center justify-between gap-4 pt-2'>
                <div className='flex min-w-0 flex-col'>
                    <h1 className='truncate type-page-title'><JobName recipe={recipe} /></h1>
                    <span className='type-secondary'>Job · attempt {job.attempt}</span>
                </div>
                <JobStatus status={job.status} />
            </header>

            <ErrorNotice error={job.failure?.message ?? null} />

            <Section title='Progress'>
                <div className='p-4'>
                    <JobTimeline job={job} start={build.createdAt} />
                </div>
            </Section>

            <Section title='Details'>
                <Details className='grid-cols-[9rem_1fr] p-4'>
                    <Detail label='Started'><DateTime value={job.startedAt} /></Detail>
                    <Detail label='Finished'><DateTime value={job.finishedAt} /></Detail>
                    <Detail label='Duration'>{job.startedAt ? <JobDuration job={job} /> : '—'}</Detail>
                    <Detail label='Writes'>
                        {recipe ? <ResourceLinks rids={Foundations.getKeys(recipe.outputs)} /> : '—'}
                    </Detail>
                    <Detail label='Reads'>
                        {recipe && recipe.inputDatasetRids.length > 0 ? <ResourceLinks rids={recipe.inputDatasetRids} /> : '—'}
                    </Detail>
                </Details>
            </Section>
        </>
    )
}

/** A titled card. */
function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Card.Root className='gap-0 py-0'>
            <h3 className='flex h-12 items-center border-b px-4 type-label font-semibold'>{title}</h3>
            {children}
        </Card.Root>
    )
}

/** A job by what it writes; one whose recipe the caller can't see is just a job. */
function JobName({ recipe }: { recipe: Forge.Recipe | undefined }) {
    if (!recipe)
        return 'Job'

    return <ResourceNames rids={Foundations.getKeys(recipe.outputs)} />
}

/** From its start: to its end, or to now, every second, while it runs. */
function JobDuration({ job }: { job: Forge.Job }) {
    return <Duration from={job.startedAt!} to={job.finishedAt} />
}

/** The first resource's name, and how many more. */
function ResourceNames({ rids }: { rids: Library.Resource.Rid[] }) {
    const more = rids.length - 1

    return (
        <>
            <ResourceName rid={rids[0]} />
            {more > 0 && ` + ${more} more`}
        </>
    )
}

function ResourceName({ rid }: { rid: Library.Resource.Rid }) {
    const resource = useResource(rid)

    return resource?.name ?? '…'
}

function ResourceLinks({ rids }: { rids: Library.Resource.Rid[] }) {
    return (
        <div className='flex flex-wrap gap-x-3 gap-y-1'>
            {rids.map(rid => <ResourceLinkByRid key={rid} rid={rid} />)}
        </div>
    )
}

function ResourceLinkByRid({ rid }: { rid: Library.Resource.Rid }) {
    const resource = useResource(rid)

    if (!resource)
        return <span className='text-muted-foreground'>…</span>

    return <ResourceLink resource={resource} />
}

// Its Library path is fetched once and cached.
function useResource(rid: Library.Resource.Rid) {
    const [resource] = LibrarySDK.useWith(
        state => state.resources[rid],
        query => [query.path(rid)],
    )

    return resource
}

// In the order its plan runs them.
function getJobsInOrder(build: Forge.Build, jobs: Record<Forge.Job.Rid, Forge.Job>): Forge.Job[] {
    const byRecipe: Record<Forge.Recipe.Rid, Forge.Job> = {}

    for (const job of Object.values(jobs))
        byRecipe[job.recipeRid] = job

    const ordered: Forge.Job[] = []

    for (const recipeRid of Forge.Build.Plan.getOrder(build.plan))
        if (byRecipe[recipeRid])
            ordered.push(byRecipe[recipeRid])

    return ordered
}
