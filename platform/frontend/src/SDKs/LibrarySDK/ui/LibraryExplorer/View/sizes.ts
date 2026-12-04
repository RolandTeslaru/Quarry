import type { ResourceIconSize } from '@/components/ResourceIcon'
import type { ViewSize } from '../root'

interface SizeStyles {
    /** The cards' grid: how narrow a card may get, and the gap between them. */
    grid:         string
    cardIcon:     ResourceIconSize
    /** The skeleton's stand-in for a card's icon, the same size. */
    cardSkeleton: string
    /** The header's text role, the size of the rows' text. */
    listHead:     string
    /** The rows' text size (cells take no role of their own), and their height. */
    listText:     string
    listRow:      string
    rowIcon:      ResourceIconSize
    kindColumn:   string
    dateColumn:   string
}

/** What each of the view's sizes draws (after PretzelGraph's FolderView). */
export const SIZE_STYLES: Record<ViewSize, SizeStyles> = {
    default: {
        grid:         'grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2',
        cardIcon:     'lg',
        cardSkeleton: 'size-16',
        listHead:     'type-body',
        listText:     '',
        listRow:      'h-8',
        rowIcon:      'sm',
        kindColumn:   'w-48',
        dateColumn:   'w-56',
    },
    sm: {
        grid:         'grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-1',
        cardIcon:     'md',
        cardSkeleton: 'size-10',
        listHead:     'type-secondary',
        listText:     'text-xs',
        listRow:      'h-6',
        rowIcon:      'xs',
        kindColumn:   'w-32',
        dateColumn:   'w-40',
    },
}
