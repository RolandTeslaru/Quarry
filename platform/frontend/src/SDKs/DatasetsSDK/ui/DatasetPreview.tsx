import { useState } from 'react'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Callout } from '@quarry/standard-ui/foundations/callout'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Icon } from '@quarry/standard-ui/icons'
import { Dataset, type Storage } from '@quarry/shared/domain'
import { DatasetsSDK } from '../sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { MonacoEditor } from '@/components/MonacoEditor'
import { fileSize } from '@/utils/format'
import { TableViewer } from '@quarry/standard-ui/components/TableViewer'

interface Props {
    rid:       Dataset.Rid
    sequence?: Dataset.Sequence                     // left out: the latest
}

/** A version's first rows, in the shared table viewer — or, for raw files with no schema, the files themselves. */
export function DatasetPreview({ rid, sequence }: Props) {
    const [, [previewRequest, versionRequest]] = DatasetsSDK.useWith(
        () => null,
        query => [query.dataset.preview(rid, sequence), query.dataset.getVersion(rid, sequence)],
    )

    const preview = previewRequest.data
    const version = versionRequest.data?.version

    if ((previewRequest.isPending && !preview) || (versionRequest.isPending && !version))
        return <Spinner className='m-4 size-6' role='status' aria-label='Loading preview' />

    if (version && !version.schema && version.files.length > 0)
        return <RawFiles rid={rid} files={version.files} />

    if (previewRequest.error) {
        return (
            <div className='p-4'>
                <ErrorNotice error={previewRequest.error} />
                <Button onClick={() => void previewRequest.refetch()}>Try again</Button>
            </div>
        )
    }

    if (!preview?.schema || preview.rows.length === 0)
        return <p className='p-4 text-sm text-muted-foreground'>No rows to preview yet.</p>

    return <TableViewer columns={preview.schema.columns} rows={preview.rows} />
}

const FORMAT_LABELS: Record<Storage.File.Format, string> = {
    parquet: 'Parquet file',
    csv:     'CSV file',
    json:    'JSON file',
}

type RawFile = Dataset.Version['files'][number]

interface RawFilesProps {
    rid:   Dataset.Rid
    files: RawFile[]
}

/**
 * A raw dataset's files, as the Library's list: no schema to read them as a table — a transform reads them
 * (`files()`). A file opens in their place: JSON as text, Parquet and CSV as rows.
 */
function RawFiles({ rid, files }: RawFilesProps) {
    const [open, setOpen] = useState<RawFile | null>(null)

    if (open)
        return <RawFileView rid={rid} file={open} onBack={() => setOpen(null)} />

    return (
        <div className='flex flex-col gap-2 p-2'>
            <Callout intent='primary' icon='th-derived' title='This dataset has no schema'>
                <p>
                    Its files are kept as they came. Apply a schema to read them as a table, or read them in a transform
                    with <code className='font-mono text-xs'>files()</code>.
                </p>
                <Button size='sm' className='mt-2' onClick={() => DatasetsSDK.dialogs.dataset.openApplySchema({ datasetRid: rid })}>
                    Apply schema…
                </Button>
            </Callout>

            <ListView.Root>
                <ListView.Header>
                    <ListView.Column>Name</ListView.Column>
                    <ListView.Column className='w-40'>Kind</ListView.Column>
                    <ListView.Column className='w-28 text-right'>Size</ListView.Column>
                </ListView.Header>
                <ListView.Body>
                    {files.map(file => (
                        <ListView.Row key={file.logicalPath} title={file.logicalPath} onClick={() => setOpen(file)}>
                            <ListView.Cell>
                                <span className='flex min-w-0 items-center gap-2'>
                                    <Icon name='document' size={16} className='shrink-0 text-muted-foreground' />
                                    <span className='truncate'>{file.logicalPath}</span>
                                </span>
                            </ListView.Cell>
                            <ListView.Cell secondary>{FORMAT_LABELS[file.format]}</ListView.Cell>
                            <ListView.Cell secondary className='text-right'>{fileSize(file.bytes)}</ListView.Cell>
                        </ListView.Row>
                    ))}
                </ListView.Body>
            </ListView.Root>
        </div>
    )
}

interface RawFileViewProps {
    rid:    Dataset.Rid
    file:   RawFile
    onBack: () => void
}

/** One raw file where the list was, under a bar back to it: JSON read-only in the code editor, Parquet and CSV as rows. */
function RawFileView({ rid, file, onBack }: RawFileViewProps) {
    return (
        <div className='flex h-full min-h-0 flex-col'>
            <div className='flex h-9 shrink-0 items-center gap-3 border-b px-4'>
                <Breadcrumb.Root className='min-w-0'>
                    <Breadcrumb.List>
                        <Breadcrumb.Item>
                            <Breadcrumb.Link asChild>
                                <button type='button' className='cursor-pointer' onClick={onBack}>Files</button>
                            </Breadcrumb.Link>
                        </Breadcrumb.Item>
                        <Breadcrumb.Separator />
                        <Breadcrumb.Item className='min-w-0'>
                            <Breadcrumb.Page className='truncate'>{file.logicalPath}</Breadcrumb.Page>
                        </Breadcrumb.Item>
                    </Breadcrumb.List>
                </Breadcrumb.Root>
                <span className='ml-auto shrink-0 type-secondary'>{FORMAT_LABELS[file.format]} · {fileSize(file.bytes)}</span>
            </div>

            <div className='relative min-h-0 flex-1'>
                <RawFileContent rid={rid} path={file.logicalPath} />
            </div>
        </div>
    )
}

interface RawFileContentProps {
    rid:  Dataset.Rid
    path: string
}

function RawFileContent({ rid, path }: RawFileContentProps) {
    const [, [fileRequest]] = DatasetsSDK.useWith(
        () => null,
        query => [query.dataset.previewFile(rid, path)],
    )

    const content = fileRequest.data

    if (fileRequest.isPending)
        return <Spinner className='m-4 size-6' role='status' aria-label='Loading the file' />

    if (fileRequest.error) {
        return (
            <div className='p-4'>
                <ErrorNotice error={fileRequest.error} />
                <Button onClick={() => void fileRequest.refetch()}>Try again</Button>
            </div>
        )
    }

    if (content!.format !== 'json')
        return <TableViewer columns={content!.columns} rows={content!.rows} />

    return (
        <div className='flex h-full flex-col'>
            {content!.truncated && (
                <p className='shrink-0 border-b px-4 py-1.5 type-secondary'>
                    Showing the first {Dataset.API.PreviewFile.MAX_TEXT_CHARS.toLocaleString()} characters of the file.
                </p>
            )}
            <div className='relative min-h-0 flex-1'>
                <MonacoEditor language='json' value={content!.text} />
            </div>
        </div>
    )
}
