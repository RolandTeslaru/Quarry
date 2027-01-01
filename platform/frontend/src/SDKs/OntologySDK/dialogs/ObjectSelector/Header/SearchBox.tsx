import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { ObjectSelectorContext } from '../sdk/context'



export function SearchBox() {

    const [currentTab, operator, canChoose, searchText, actions] = ObjectSelectorContext.useStore((s, sdk) => [
        s.currentTab,
        s.condition.operator,
        s.selectors.canChoose(s),
        s.selectors.searchText(s),
        sdk.actions,
    ])

    let label = 'Search objects'

    if (currentTab === 'selected')
        label = 'Search selected'

    if (!canChoose)
        label = 'Text in the ID'

    return (
        <SearchInput
            key={currentTab + operator}
            autoFocus={currentTab === 'all'}
            defaultValue={searchText}
            shape='input'
            size='sm'
            wrapperClassName='w-48 min-w-0 @max-[40rem]:flex-1'
            aria-label={label}
            placeholder={`${label}…`}
            maxLength={512}
            onSearch={actions.view.setText}
        />
    )
}
