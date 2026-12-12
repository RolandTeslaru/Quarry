import type { ReactNode } from 'react'
import { Library } from '@quarry/shared/domain'
import { BoxFlatIllustration, BoxFrontIllustration, BoxIllustration, CodeWorkspaceFrontIllustration, DataConnectionFlatIllustration, DataConnectionFrontIllustration, DataConnectionIllustration, DatasetIllustration, FolderFlatIllustration, FolderFrontIllustration, FolderIllustration, Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Glyph } from '@/AppKit/glyph/Glyph'
import { resourceGlyph } from '@/routes/shell.layout/components/apps'
import { resourceIcon } from './ResourceLink'

/** xs: inline — rows, links, the tree, pickers. sm: a little larger — dialog headers, recents. md: small cards. lg: cards. */
export type ResourceIconSize = 'xs' | 'sm' | 'md' | 'lg'

const PIXELS: Record<ResourceIconSize, number> = { xs: 16, sm: 20, md: 40, lg: 64 }

type Mark = (pixels: number, className: string) => ReactNode

/**
 * A type's own marks, by size, where it has them (Typology's icons). At a size
 * it doesn't list it shows its app's glyph.
 */
const MARKS: Partial<Record<Library.Resource.Type, Partial<Record<ResourceIconSize, Mark>>>> = {
    // The brick, shaded from the front, small and on cards; flat inline (the app's glyph).
    workspace: {
        sm: (pixels, className) => <CodeWorkspaceFrontIllustration className={className} style={{ width: pixels, height: pixels }} />,
        md: (pixels, className) => <CodeWorkspaceFrontIllustration className={className} style={{ width: pixels, height: pixels }} />,
        lg: (pixels, className) => <CodeWorkspaceFrontIllustration className={className} style={{ width: pixels, height: pixels }} />,
    },
    // The full sheet on cards; flat inline and small (the app's glyph), where its thin border would vanish.
    dataset: {
        md: (pixels, className) => <DatasetIllustration className={className} style={{ width: pixels, height: pixels }} />,
        lg: (pixels, className) => <DatasetIllustration className={className} style={{ width: pixels, height: pixels }} />,
    },
    // The disc stack: flat inline, simpler small, shaded on cards (also the app's own glyph).
    source: {
        xs: (pixels, className) => <DataConnectionFlatIllustration className={className} style={{ width: pixels, height: pixels }} />,
        sm: (pixels, className) => <DataConnectionFrontIllustration className={className} style={{ width: pixels, height: pixels }} />,
        md: (pixels, className) => <DataConnectionIllustration className={className} style={{ width: pixels, height: pixels }} />,
        lg: (pixels, className) => <DataConnectionIllustration className={className} style={{ width: pixels, height: pixels }} />,
    },
}

/** Projects: the cardboard box — flat inline, simpler small, shaded large (Typology's icons). */
const PROJECT_MARKS: Record<ResourceIconSize, Mark> = {
    xs: (pixels, className) => <BoxFlatIllustration className={className} style={{ width: pixels, height: pixels }} />,
    sm: (pixels, className) => <BoxFrontIllustration className={className} style={{ width: pixels, height: pixels }} />,
    md: (pixels, className) => <BoxIllustration className={className} style={{ width: pixels, height: pixels }} />,
    lg: (pixels, className) => <BoxIllustration className={className} style={{ width: pixels, height: pixels }} />,
}

/** Folders: flat inline, simpler small, shaded large (Typology's icons). */
const FOLDER_MARKS: Record<ResourceIconSize, Mark> = {
    xs: (pixels, className) => <FolderFlatIllustration className={className} style={{ width: pixels, height: pixels }} />,
    sm: (pixels, className) => <FolderFrontIllustration className={className} style={{ width: pixels, height: pixels }} />,
    md: (pixels, className) => <FolderIllustration className={className} style={{ width: pixels, height: pixels }} />,
    lg: (pixels, className) => <FolderIllustration className={className} style={{ width: pixels, height: pixels }} />,
}

interface Props {
    type:       Library.Resource.Type
    size?:      ResourceIconSize
    className?: string
}

/**
 * A resource's mark, the same everywhere it's shown (rows, links, recents, the
 * tree, pickers, cards): a project is the box and a folder the folder, by size; a type
 * with its own mark at this size shows it (workspaces: the shaded front brick small and on cards;
 * datasets: the full sheet on cards; sources: the disc stack, flat, simpler, then shaded); anything else is the glyph of the app
 * that opens it — same icon, same colours as the app.
 */
export function ResourceIcon({ type, size = 'xs', className }: Props) {
    const pixels = PIXELS[size]

    if (type === 'project')
        return PROJECT_MARKS[size](pixels, cn('shrink-0', className))

    if (Library.Resource.CONTAINERS.includes(type))
        return FOLDER_MARKS[size](pixels, cn('shrink-0', className))

    const mark = MARKS[type]?.[size]

    if (mark)
        return mark(pixels, cn('shrink-0', className))

    const glyph = resourceGlyph(type)

    if (glyph)
        return <Glyph glyph={glyph} size={pixels} bare className={cn('shrink-0', className)} />

    return <Icon name={resourceIcon(type)} size={pixels} className={cn('shrink-0 text-muted-foreground', className)} />
}
