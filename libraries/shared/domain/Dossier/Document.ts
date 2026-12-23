import { z } from "zod"

export namespace Document {

    const TextStyle = z.object({
        fontFamily: z.string().nullish(),
        fontSize:   z.string().nullish(),
        color:      z.string().nullish(),
        lineHeight: z.string().nullish(),
    })

    const Mark = z.union([
        z.object({
            type: z.enum(["bold", "italic", "underline", "strike", "code", "highlight"]),
        }),
        z.object({
            type:  z.literal("textStyle"),
            attrs: TextStyle,
        }),
    ])

    const Inline = z.object({
        type:  z.literal("text"),
        text:  z.string().min(1),
        marks: Mark.array().optional(),
    }).or(z.object({ type: z.literal("hardBreak") }))

    const Alignment = z.object({
        textAlign: z.enum(["left", "center", "right", "justify"]).nullable(),
    })

    const Paragraph = z.object({
        type:    z.literal("paragraph"),
        attrs:   Alignment.optional(),
        content: Inline.array().optional(),
    })

    const Heading = z.object({
        type:    z.literal("heading"),
        attrs:   Alignment.extend({
            level: z.literal([1, 2, 3]),
        }),
        content: Inline.array().optional(),
    })

    const CodeBlock = z.object({
        type:    z.literal("codeBlock"),
        attrs:   z.object({ language: z.string().nullable() }).optional(),
        content: Inline.array().optional(),
    })

    const ListItem = z.object({
        type: z.literal("listItem"),
        get content() {
            return z.tuple([Paragraph], Block)
        },
    })

    const Block = z.union([
        Paragraph,
        Heading,
        CodeBlock,
        z.object({ type: z.literal("horizontalRule") }),
        z.object({
            type: z.literal("blockquote"),
            get content() {
                return Block.array().min(1)
            },
        }),
        z.object({
            type:    z.enum(["bulletList", "orderedList"]),
            attrs:   z.object({
                start: z.number(),
                type:  z.string().nullish(),
            }).optional(),
            content: ListItem.array().min(1),
        }),
    ])

    export const Schema = z.object({
        type:    z.literal("doc"),
        content: Block.array().min(1),
    })
}
export type Document = z.infer<typeof Document.Schema>
