import type { ReactNode } from 'react'
import type { InputVariant } from '@quarry/standard-ui/foundations/input'
import { cn } from '@quarry/standard-ui/utils/cn'
import { useLibraryExplorer } from '../root'
import { SearchInput as SearchInputComponent} from '@quarry/standard-ui/foundations/searchInput'

interface HeaderProps {
    className?: string
    children:   ReactNode
}

/** A bar pinned above the tree, usually holding its search. */
export function Header({ className, children }: HeaderProps) {
    return (
        <div className={cn('sticky top-0 z-10 flex items-center gap-2 surface px-3 py-2', className)}>
            {children}
        </div>
    )
}

interface SearchInputProps {
    className?: string
    variant?:   InputVariant
}

/** Filters the tree's loaded rows by name. */
export function SearchInput({ className, variant }: SearchInputProps) {
    const { treeSearchQuery, setTreeSearchQuery } = useLibraryExplorer()

    return (
        <SearchInputComponent
            type='text'
            size='sm'
            variant={variant}
            placeholder='Filter…'
            aria-label='Filter the tree'
            className={cn('flex-1 rounded-md! ', className)}
            onSearch={value => setTreeSearchQuery(value)}
        />
    )
}
