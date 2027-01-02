import { use } from 'react'
import { Icon } from '@quarry/standard-ui/icons'
import { MenuContext } from '@/components/StackedMenu'
import { useResourceUrl, type MenuResource } from './resource'

interface Props {
    resource: MenuResource
}



export function OpenIn({ resource }: Props) {

    const Menu = use(MenuContext)
    const url  = useResourceUrl(resource)

    return (
        <Menu.Sub>
            <Menu.SubTrigger>
                <Icon name='share' />
                Open in
            </Menu.SubTrigger>
            <Menu.SubContent>
                <Menu.Item onSelect={() => window.open(url, '_blank')}>
                    <Icon name='share' />
                    New tab
                </Menu.Item>
                <Menu.Item onSelect={() => window.open(url, '_blank', 'popup')}>
                    <Icon name='application' />
                    New window
                </Menu.Item>
            </Menu.SubContent>
        </Menu.Sub>
    )
}
