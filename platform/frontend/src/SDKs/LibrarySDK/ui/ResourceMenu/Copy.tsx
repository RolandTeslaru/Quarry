import { use } from 'react'
import { Icon } from '@quarry/standard-ui/icons'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Library } from '@quarry/shared/domain'
import { MenuContext } from '@/components/StackedMenu'
import { LibrarySDK } from '../../sdk'
import { useResourceUrl, type MenuResource } from './resource'

interface Props {
    resource: MenuResource
}



// What names it.
export function Copy({ resource }: Props) {

    const { rid, name } = resource

    const Menu = use(MenuContext)
    const url  = useResourceUrl(resource)
    const link = new URL(url, window.location.origin).href

    // Asked for as the menu opens, so the path is there to copy by the time it's chosen.
    const [path] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, rid),
        query => [query.resource.getPath(rid)],
    )

    return (
        <Menu.Sub>
            <Menu.SubTrigger>
                <Icon name='duplicate' />
                Copy
            </Menu.SubTrigger>
            <Menu.SubContent>
                <Menu.Item onSelect={() => void copy(rid, 'RID copied')}>
                    <Icon name='id-number' />
                    RID
                </Menu.Item>
                <Menu.Item disabled={!path.length} onSelect={() => void copy(Library.Resource.getPath(path), 'Path copied')}>
                    <Icon name='root-folder' />
                    Path
                </Menu.Item>
                <Menu.Item onSelect={() => void copy(link, 'Link copied')}>
                    <Icon name='link' />
                    Link
                </Menu.Item>
                <Menu.Item onSelect={() => void copy(name, 'Name copied')}>
                    <Icon name='clipboard' />
                    Name
                </Menu.Item>
            </Menu.SubContent>
        </Menu.Sub>
    )
}



async function copy(text: string, message: string) {
    await navigator.clipboard.writeText(text)

    NotificationSDK.toast.success(message)
}
