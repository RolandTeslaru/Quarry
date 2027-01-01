import { use, useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { StackedContext, StackedPopover } from '@/components/StackedMenu'
import type { Confirmation } from '@/components/StackedMenu/ConfirmPanel'
import { openConfirmDialog, PlaygroundConfirmPanel } from './confirmation'
import { sendRequest, SettingsContext } from './settings'

interface Audience {
    label: string
    icon:  IconName
}

const AUDIENCES: Record<string, Audience> = {
    me: {
        label: 'Only me',
        icon:  'lock',
    },
    project: {
        label: 'People in the project',
        icon:  'people',
    },
    everyone: {
        label: 'Everyone in the workspace',
        icon:  'globe',
    },
}



// Most choices apply at once. The one with consequences asks first.
export function SharingPopover() {

    const [open, setOpen]         = useState(false)
    const [audience, setAudience] = useState('project')

    const { label, icon } = AUDIENCES[audience]

    return (
        <StackedPopover
            open={open}
            onOpenChange={setOpen}
            trigger={<Button icon={icon} endIcon='caret-down'>{label}</Button>}
        >
            <AudienceList value={audience} onChange={setAudience} />
        </StackedPopover>
    )
}



interface AudienceListProps {
    value:    string
    onChange: (audience: string) => void
}



function AudienceList({ value, onChange }: AudienceListProps) {

    const settings  = use(SettingsContext)
    const stack     = use(PanelStackContext)
    const { close } = use(StackedContext)

    const share: Confirmation = {
        title:        'Share with everyone?',
        description:  'All 48 people in the workspace will be able to open it, and find it in search.',
        approveLabel: 'Share',
        intent:       'warning',
        onApprove:    handleShare,
    }

    async function handleShare() {
        await sendRequest(settings)
        onChange('everyone')
    }

    function handleSelect(audience: string) {
        if (audience !== 'everyone' || audience === value) {
            onChange(audience)
            return close()
        }

        if (settings.confirmIn === 'panel')
            return stack.push(<PlaygroundConfirmPanel confirmation={share} />)

        close()
        openConfirmDialog(share)
    }

    return (
        <div role='group' aria-label='Who can open it' className='flex w-64 flex-col'>
            {Object.entries(AUDIENCES).map(([id, { label, icon }]) => (
                <Button key={id} variant='minimal' icon={icon} aria-pressed={id === value}
                    className='w-full justify-start rounded-none px-3 font-normal transition-none hover:bg-accent focus-visible:ring-inset'
                    onClick={() => handleSelect(id)}
                >
                    <span className='flex-1 text-left'>{label}</span>
                    {id === value && <Icon name='tick' className='text-primary' />}
                </Button>
            ))}
        </div>
    )
}
