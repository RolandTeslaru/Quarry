import { Button } from '@quarry/standard-ui/foundations/button'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { Icon } from '@quarry/standard-ui/icons'
import type { DataConnection } from '@quarry/shared/domain'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { fileSize } from '@/utils/format'
import { getFileName, getFolderName, matchesGlob } from './files'

interface Props {
    folder:    DataConnection.Source.Folder
    /** A glob over the files' names, as a sync's pattern: only the files matching it show. */
    pattern:   string
    onOpen:    (prefix: string) => void
    onAddFile: (file: DataConnection.Source.File) => void
}

/**
 * One level of a source's folder, as the Library lists: its subfolders first, each opening, then its files, each with
 * a way to sync just it.
 */
export function SourceFolderList({ folder, pattern, onOpen, onAddFile }: Props) {
    const files = folder.files.filter(file => matchesGlob(getFileName(file.key), pattern))

    if (folder.folders.length === 0 && files.length === 0) {
        const description = pattern ? `No file here matches ${pattern}.` : 'This folder is empty.'

        return <NonIdealState icon='folder-open' iconSize={28} description={description} />
    }

    return (
        <div className='flex flex-col gap-2 p-2'>
            <ListView.Root>
                <ListView.Header>
                    <ListView.Column>Name</ListView.Column>
                    <ListView.Column className='w-28 text-right'>Size</ListView.Column>
                    <ListView.Column className='w-52'>Last modified</ListView.Column>
                    <ListView.Column className='w-14'><span className='sr-only'>Sync</span></ListView.Column>
                </ListView.Header>
                <ListView.Body>
                    {folder.folders.map(prefix => (
                        <ListView.Row key={prefix} title={prefix} onClick={() => onOpen(prefix)}>
                            <ListView.Cell>
                                <span className='flex min-w-0 items-center gap-2'>
                                    <Icon name='folder-close' size={16} className='shrink-0 text-muted-foreground' />
                                    <span className='truncate'>{getFolderName(prefix)}</span>
                                </span>
                            </ListView.Cell>
                            <ListView.Cell />
                            <ListView.Cell />
                            <ListView.Cell />
                        </ListView.Row>
                    ))}

                    {files.map(file => (
                        <ListView.Row key={file.key} title={file.key}>
                            <ListView.Cell>
                                <span className='flex min-w-0 items-center gap-2'>
                                    <Icon name='document' size={16} className='shrink-0 text-muted-foreground' />
                                    <span className='truncate'>{getFileName(file.key)}</span>
                                </span>
                            </ListView.Cell>
                            <ListView.Cell secondary className='text-right tabular-nums'>{fileSize(file.bytes)}</ListView.Cell>
                            <ListView.Cell secondary className='tabular-nums'>
                                <DateTime value={new Date(file.lastModified)} />
                            </ListView.Cell>
                            <ListView.Cell className='text-right'>
                                <Button
                                    variant='minimal'
                                    size='sm'
                                    icon='add'
                                    aria-label={`Add a sync for ${getFileName(file.key)}`}
                                    onClick={() => onAddFile(file)}
                                />
                            </ListView.Cell>
                        </ListView.Row>
                    ))}
                </ListView.Body>
            </ListView.Root>

            {folder.truncated && (
                <p className='px-2 type-secondary'>Showing the first 1,000 entries: a sync still copies every file.</p>
            )}
        </div>
    )
}
