import { Button } from '@quarry/standard-ui/foundations/button'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Separator } from '@quarry/standard-ui/foundations/separator'
import { keepKey } from './Column'
import { LinkTypeSelectorContext } from './sdk/context'

const SEARCH_DELAY = 200

interface Props {
    title:   string
    onBack?: () => void
}



export function Header({ title, onBack }: Props) {

    const [searchText, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [s.searchText, sdk.actions])

    return (
        <header className='flex h-9 shrink-0 items-center gap-1 border-b px-1'>
            {onBack && (
                <Button variant='minimal' icon='chevron-left' aria-label='Back'
                    onClick={onBack}
                    onKeyDown={keepKey}
                />
            )}
            <h3 className='shrink-0 px-1 type-column-header'>{title}</h3>
            <Separator orientation='vertical' className='mx-1 h-4!' />

            <SearchInput autoFocus size='sm' variant='ghost-no-focus' wrapperClassName='min-w-0 flex-1'
                aria-label='Search' placeholder='Search…'
                delay={SEARCH_DELAY}
                defaultValue={searchText}
                onSearch={actions.setSearchText}
            />
        </header>
    )
}
