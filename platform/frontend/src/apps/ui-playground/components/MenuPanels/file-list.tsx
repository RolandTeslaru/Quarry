import { useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ListView } from '@/components/ListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { StackedContextMenu, StackedDropdownMenu } from '@/components/StackedMenu'
import { FileMenuItems } from './file-menu'
import { SAMPLE_FILES, type SampleFile } from './files'



// A list as in the Library: right-click a file, or use its button.
export function FileList() {

    const [files, setFiles] = useState(SAMPLE_FILES)

    function handleRename(id: string, name: string) {
        setFiles(files => files.map(file => {
            if (file.id === id)
                return { ...file, name }

            return file
        }))
    }

    function handleTrash(id: string) {
        setFiles(files => files.filter(file => file.id !== id))
    }

    return (
        <>
            <ListView.Root onCard aria-label='Sample files'>
                <ListView.Body>
                    {files.map(file => (
                        <FileRow
                            key={file.id}
                            file={file}
                            onRename={name => handleRename(file.id, name)}
                            onTrash={() => handleTrash(file.id)}
                        />
                    ))}
                </ListView.Body>
            </ListView.Root>

            {files.length < SAMPLE_FILES.length && (
                <Button size='sm' variant='minimal' icon='undo' className='mt-2' onClick={() => setFiles(SAMPLE_FILES)}>
                    Bring the files back
                </Button>
            )}
        </>
    )
}



interface FileRowProps {
    file:     SampleFile
    onRename: (name: string) => void
    onTrash:  () => void
}



function FileRow({ file, onRename, onTrash }: FileRowProps) {

    const items = <FileMenuItems file={file} onRename={onRename} onTrash={onTrash} />

    return (
        <StackedContextMenu items={items}>
            <ListView.Row>
                <ListView.Cell>
                    <div className='flex items-center gap-2'>
                        <ResourceIcon type={file.type} />
                        <span className='min-w-0 flex-1 truncate'>{file.name}</span>

                        <StackedDropdownMenu
                            trigger={<Button variant='minimal' size='icon-xs' icon='more' aria-label={`Actions for ${file.name}`} />}
                        >
                            {items}
                        </StackedDropdownMenu>
                    </div>
                </ListView.Cell>
            </ListView.Row>
        </StackedContextMenu>
    )
}
