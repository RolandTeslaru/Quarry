import { z } from 'zod'
import { Mediaset } from '@quarry/shared/domain'

export const formats: Record<string, Mediaset.Configuration> = {}

for (const option of Mediaset.Configuration.Schema.options) {
    const format = option.shape.primaryFormat
    let values: (string | null)[]

    if (format instanceof z.ZodEnum)
        values = format.options
    else if (format instanceof z.ZodLiteral)
        values = [format.value]
    else
        values = [null]

    for (const primaryFormat of values) {
        formats[primaryFormat ?? 'multimodal'] = option.parse({
            schemaType: option.shape.schemaType.value,
            primaryFormat,
        })
    }
}



export const Schema = z.object({
    name:      z.string(),
    parentRid: z.string({ error: 'Choose a project or folder' }),
    format:    z.string(),
}).transform(({ format, ...resource }): z.input<typeof Mediaset.API.Create.Request> => ({
    ...resource,
    ...formats[format],
})).pipe(Mediaset.API.Create.Request)
