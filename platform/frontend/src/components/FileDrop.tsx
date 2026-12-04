import { useState, type ComponentProps } from 'react'
import { useDropzone, type Accept, type FileRejection } from 'react-dropzone'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { fileSize } from '@/utils/format'

interface Props extends Omit<ComponentProps<'div'>, 'onChange'> {
    value:     File | undefined
    onChange:  (file: File | undefined) => void
    /** MIME type → extensions; matched by extension too, as browsers give Parquet no MIME type. */
    accept:    Accept
    /** Under the prompt: which files, in words ("CSV, Parquet or JSON"). */
    hint:      string
    disabled?: boolean
}

/**
 * One file, dropped on the area or chosen with a click (react-dropzone); once chosen, it shows as a card
 * with its name and size, and a button to clear it. Inside `Form.Control`, its label and errors reach it.
 *
 *   <FileDrop value={file} onChange={setFile} accept={{ 'text/csv': ['.csv'] }} hint='A CSV file' />
 */
export function FileDrop({ value, onChange, accept, hint, disabled = false, className, ...props }: Props) {
    const [rejected, setRejected] = useState<string | null>(null)

    function drop(accepted: File[], rejections: FileRejection[]) {
        setRejected(rejections[0]?.file.name ?? null)

        if (accepted[0])
            onChange(accepted[0])
    }

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        accept,
        disabled,
        multiple: false,
        onDrop:   drop,
    })

    return (
        <div
            {...getRootProps(props)}
            className={cn(
                'flex min-h-32 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed',
                'surface p-4 text-center outline-none transition-colors',
                'hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50',
                'aria-invalid:border-destructive',
                isDragActive && 'border-primary bg-highlight hover:bg-highlight',
                disabled && 'cursor-default opacity-50',
                className,
            )}
        >
            <input {...getInputProps()} />

            {value
                ? <ChosenFile file={value} disabled={disabled} onClear={() => onChange(undefined)} />
                : <Prompt dragging={isDragActive} hint={hint} rejected={rejected} />}
        </div>
    )
}

interface PromptProps {
    dragging: boolean
    hint:     string
    rejected: string | null
}

function Prompt({ dragging, hint, rejected }: PromptProps) {
    return (
        <>
            <Icon name='upload' size={20} className={dragging ? 'text-primary' : 'text-muted-foreground'} />
            <span className='type-body'>{dragging ? 'Drop the file to choose it' : 'Drop a file here, or click to choose one'}</span>
            {rejected
                ? <span className='type-secondary text-destructive'>{rejected} isn’t one of these: {hint}.</span>
                : <span className='type-secondary'>{hint}</span>}
        </>
    )
}

interface ChosenFileProps {
    file:     File
    disabled: boolean
    onClear:  () => void
}

// The area still opens the picker around it, to choose another; clearing doesn't.
function ChosenFile({ file, disabled, onClear }: ChosenFileProps) {
    return (
        <span className='flex w-full items-center gap-3 text-left'>
            <Icon name='document' size={24} className='shrink-0 text-muted-foreground' />
            <span className='flex min-w-0 flex-1 flex-col'>
                <span className='truncate type-label'>{file.name}</span>
                <span className='type-secondary'>{fileSize(file.size)} · drop or click to choose another</span>
            </span>
            <Button
                variant='minimal'
                icon='small-cross'
                aria-label={`Remove ${file.name}`}
                disabled={disabled}
                onClick={event => {
                    event.stopPropagation()
                    onClear()
                }}
            />
        </span>
    )
}
