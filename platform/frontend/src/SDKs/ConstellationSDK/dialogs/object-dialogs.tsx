import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { type Constellation, Ontology } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { ObjectTypePicker } from '@/SDKs/OntologySDK/ui/ObjectTypePicker'
import { ConstellationSDK } from '../sdk'

const Schema = z.object({
    objectTypeRid: z.string().min(1, 'Choose an object type').pipe(Ontology.ObjectType.Rid),
    primaryKey:    z.string().min(1, 'Enter a primary key').pipe(Ontology.Object.PK),
})

interface Props {
    rid:    Constellation.Rid
    dialog: DialogSDK.TemplateProps
}



export function openAddObjectDialog({ rid }: { rid: Constellation.Rid }) {
    DialogSDK.actions.push('add-constellation-object', dialog => (
        <AddObjectDialog rid={rid} dialog={dialog} />
    ))
}



function AddObjectDialog({ rid, dialog }: Props) {

    const form = useForm<z.input<typeof Schema>, unknown, z.output<typeof Schema>>({
        resolver:      zodResolver(Schema),
        defaultValues: {
            objectTypeRid: '',
            primaryKey:    '',
        },
    })

    function submit({ objectTypeRid, primaryKey }: z.output<typeof Schema>) {

        const objectRid = Ontology.Object.createRid(objectTypeRid, primaryKey)
        const nodes     = ConstellationSDK.state.documents[rid].nodes

        if (ConstellationSDK.selectors.hasObject(nodes, objectRid)) {
            form.setError('primaryKey', { message: 'This object is already on the canvas.' })
            return
        }

        ConstellationSDK.actions.graph.add(rid, objectRid)

        DialogSDK.actions.pop(dialog.entry.dialogId)
    }

    return (
        <DialogSDK.Template {...dialog} className='w-[min(520px,calc(100vw-32px))]'>
            <Dialog.Header>
                <Dialog.Title>Add object</Dialog.Title>
                <Dialog.Description>
                    The canvas uses the primary key as entered. It won’t check whether the object exists.
                </Dialog.Description>
            </Dialog.Header>

            <Form.Root {...form}>
                <form onSubmit={form.handleSubmit(submit)} autoComplete='off'>
                    <Dialog.Body className='flex flex-col gap-4'>
                        <Form.Field control={form.control} name='objectTypeRid' render={({ field }) => (
                            <Form.Item>
                                <Form.Label>Object type</Form.Label>
                                <Form.Control>
                                    <ObjectTypePicker value={field.value} onChange={field.onChange} />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )} />

                        <Form.Field control={form.control} name='primaryKey' render={({ field }) => (
                            <Form.Item>
                                <Form.Label>Primary key</Form.Label>
                                <Form.Control>
                                    <Input {...field} />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )} />
                    </Dialog.Body>

                    <Dialog.Footer>
                        <Dialog.Cancel>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary'>Add to canvas</Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}
