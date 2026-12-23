import { z } from "zod"
import { Resource as LibraryResource } from "../Library/Resource"
import { Object as OntologyObject } from "../Ontology/Object"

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

    export namespace Mention {

        const Base = z.object({
            marks: Mark.array().optional(),
        })

        export namespace Resource {
            export const Schema = Base.extend({
                type:  z.literal("resourceMention"),
                attrs: z.object({ rid: LibraryResource.Rid }),
            })
        }
        export type Resource = z.infer<typeof Resource.Schema>

        export namespace Object {
            export const Schema = Base.extend({
                type:  z.literal("objectMention"),
                attrs: OntologyObject.Reference.Schema,
            })
        }
        export type Object = z.infer<typeof Object.Schema>

        export const Schema = z.discriminatedUnion("type", [Resource.Schema, Object.Schema])
    }
    export type Mention = z.infer<typeof Mention.Schema>

    const Inline = z.union([
        z.object({
            type:  z.literal("text"),
            text:  z.string().min(1),
            marks: Mark.array().optional(),
        }),
        z.object({ type: z.literal("hardBreak") }),
        Mention.Schema,
    ])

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
