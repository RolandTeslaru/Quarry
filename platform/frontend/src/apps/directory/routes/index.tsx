import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Home } from '@/AppKit'
import { IdentitySDK } from '@/SDKs/IdentitySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { number } from '@/utils/format'
import { PeopleTable } from '../components/PeopleTable'
import { StaffBadges } from '../components/StaffBadges'

export const Route = createFileRoute('/_shell/directory/')({
    component: DirectoryApp,
})

/** The Directory app: the workspace's people, then the accounts Quarry works as. */
function DirectoryApp() {
    const [, [usersRequest]] = IdentitySDK.useWith(() => null, query => [query.users])

    const users = Object.values(usersRequest.data ?? {})
    const people = users.filter(user => !user.internal)
    const accounts = users.filter(user => user.internal)

    return (
        <Home.Root>
            <Home.Header artwork={<StaffBadges />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Home.Section
                    title='People'
                    meta={usersRequest.isSuccess && <>{number(people.length)} in this workspace</>}
                    actions={
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh people'
                            loading={usersRequest.isFetching}
                            onClick={() => void usersRequest.refetch()}
                        />
                    }
                >
                    <ErrorNotice error={usersRequest.error} />

                    {usersRequest.isPending && <Spinner className='size-6' role='status' aria-label='Loading' />}

                    {people.length > 0 && <PeopleTable users={people} />}
                </Home.Section>

                {accounts.length > 0 && (
                    <Home.Section title="Quarry's accounts" meta='Nobody signs in as them: services work as them'>
                        <PeopleTable users={accounts} />
                    </Home.Section>
                )}
            </Home.Content>
        </Home.Root>
    )
}
