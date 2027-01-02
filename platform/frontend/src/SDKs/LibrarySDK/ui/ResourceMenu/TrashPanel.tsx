import { use } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Library } from '@quarry/shared/domain'
import { Panel, PanelError } from '@/components/StackedMenu'
import { ConfirmPanel } from '@/components/StackedMenu/ConfirmPanel'
import { ResourceIcon } from '@/components/ResourceIcon'
import { number } from '@/utils/format'
import { LibrarySDK } from '../../sdk'
import type { MenuResource } from './resource'

interface Props {
    resource: MenuResource

    // In place of what trashing does to any resource.
    description?: string
}

// A project or folder takes what's in it along: "they", not "it".
const WORDS = {
    one: {
        subject: 'It leaves',
        them:    'it',
        theyre:  'it’s',
    },
    container: {
        subject: 'It and everything in it leave',
        them:    'them',
        theyre:  'they’re',
    },
}



// Asks before trashing: what goes with it, and what stops working until it's restored.
export function TrashPanel({ resource, description }: Props) {

    const { rid, name, type } = resource

    const [, [impact]] = LibrarySDK.useWith(
        () => null,
        query => [query.resource.getImpact([rid])],
    )

    let words = WORDS.one

    if (Library.Resource.CONTAINERS.includes(type))
        words = WORDS.container

    const { subject, them, theyre } = words

    const defaultDescription = `${subject} the Library, and nothing can use ${them}. You can restore ${them} from the trash for ${Library.Resource.TRASH_RETENTION_DAYS} days; after that, ${theyre} purged for good.`

    return (
        <ConfirmPanel
            confirmation={{
                title:        `Move “${name}” to the trash?`,
                description:  description ?? defaultDescription,
                approveLabel: 'Move to trash',
                intent:       'warning',
                onApprove:    () => LibrarySDK.actions.resource.trash(resource),
            }}
            disabled={impact.isPending}
            showsError={false}
        >
            {impact.isPending && (
                <div className='mt-2 flex items-center gap-2'>
                    <Spinner className='size-4' role='status' aria-label='Checking what goes with it' />
                    <span className='type-secondary'>Checking what goes with it…</span>
                </div>
            )}

            <PanelError error={impact.error} />

            {impact.data && <Impact rid={rid} impact={impact.data} />}
        </ConfirmPanel>
    )
}



interface ImpactProps {
    rid:    Library.Resource.Rid
    impact: Library.API.Resource.Impact.Response
}



// What's in it, and what outside it breaks. Each slides to its list.
function Impact({ rid, impact }: ImpactProps) {

    const contents = impact.resources.filter(resource => resource.rid !== rid)
    const { broken } = impact

    let contentsLabel = `Takes ${number(contents.length)} items with it`
    let brokenLabel   = `Breaks ${number(broken.length)} things that use it`

    if (contents.length === 1)
        contentsLabel = 'Takes 1 item with it'

    if (broken.length === 1)
        brokenLabel = 'Breaks 1 thing that uses it'

    return (
        <div className='mt-1 flex flex-col items-start empty:hidden'>
            {contents.length > 0 && (
                <ImpactButton label={contentsLabel} title='Also moved to the trash' resources={contents} />
            )}
            {broken.length > 0 && (
                <ImpactButton label={brokenLabel} title='Breaks until it’s restored' resources={broken} />
            )}
        </div>
    )
}



interface ImpactButtonProps {
    label:     string
    title:     string
    resources: Library.Resource.Base[]
}



function ImpactButton({ label, title, resources }: ImpactButtonProps) {

    const stack = use(PanelStackContext)

    const list = (
        <Panel title={title}>
            <ul className='min-h-0 overflow-y-auto pb-1'>
                {resources.map(({ rid, name, type }) => (
                    <li key={rid} className='flex h-8 items-center gap-2 px-3 text-sm'>
                        <ResourceIcon type={type} size='xs' />
                        <span title={name} className='min-w-0 truncate'>{name}</span>
                    </li>
                ))}
            </ul>
        </Panel>
    )

    return (
        <Button size='sm' variant='minimal' endIcon='chevron-right' className='-ml-2.5' onClick={() => stack.push(list)}>
            {label}
        </Button>
    )
}
