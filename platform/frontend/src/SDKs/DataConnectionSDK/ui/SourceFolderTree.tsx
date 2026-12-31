import { useState } from 'react'
import { Icon } from '@quarry/standard-ui/icons'
import type { DataConnection } from '@quarry/shared/domain'
import { Tree } from '@/components/Tree'
import { DataConnectionSDK } from '../sdk'
import { getFolderName } from './files'

interface Props {
    rid:      DataConnection.Source.Rid
    /** The folder open in the content, as its prefix ("" the root); null: none. */
    selected: string | null
    onSelect: (prefix: string) => void
}

/**
 * A source's folders as a tree, from its root: each folder listed live the first time it's opened. The root and the
 * open folder's ancestors start open.
 */
export function SourceFolderTree({ rid, selected, onSelect }: Props) {
    return (
        <Tree.Root size='sm' aria-label='Source folders'>
            <FolderItem rid={rid} prefix='' isLast selected={selected} onSelect={onSelect} />
        </Tree.Root>
    )
}

interface FolderItemProps extends Props {
    prefix: string
    isLast: boolean
}

function FolderItem({ rid, prefix, isLast, selected, onSelect }: FolderItemProps) {
    const [expanded, setExpanded] = useState(selected?.startsWith(prefix) ?? prefix === '')

    const [, [folderRequest]] = DataConnectionSDK.useWith(
        () => null,
        query => [{ ...query.source.browse(rid, prefix), enabled: expanded }],
    )

    const folders = folderRequest.data?.folders ?? []
    const name    = getFolderName(prefix)

    return (
        <Tree.Item
            isLast={isLast}
            active={selected === prefix}
            expanded={expanded}
            loading={expanded && folderRequest.isPending}
            empty={folderRequest.isSuccess && folders.length === 0}
            onToggle={() => setExpanded(!expanded)}
            onClick={() => onSelect(prefix)}
            toggleLabel={expanded ? `Collapse ${name}` : `Expand ${name}`}
            label={(
                <>
                    <Icon name={expanded ? 'folder-open' : 'folder-close'} size={12} className='mr-1.5 shrink-0 text-muted-foreground' />
                    <span className='min-w-0 flex-1 truncate' title={prefix || '/'}>{name}</span>
                </>
            )}
        >
            {folders.map((folder, index) => (
                <FolderItem
                    key={folder}
                    rid={rid}
                    prefix={folder}
                    isLast={index === folders.length - 1}
                    selected={selected}
                    onSelect={onSelect}
                />
            ))}
        </Tree.Item>
    )
}
