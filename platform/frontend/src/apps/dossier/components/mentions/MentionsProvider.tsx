import { createContext, useContext, type ReactNode } from 'react'
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { type Editor, useEditorState } from '@tiptap/react'
import { Ontology, type Library, type Mediaset } from '@quarry/shared/domain'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'

import ObjectType = Ontology.ObjectType
import Reference  = Ontology.Object.Reference

interface Mentions {
    resources: UseQueryResult<Record<Library.Resource.Rid, Library.Resource.Base>>
    objects:   UseQueryResult<Record<string, Ontology.Object.Instance>>
    types:     UseQueryResult<Record<ObjectType.Rid, ObjectType.Meta>>
    media:     UseQueryResult<Record<Mediaset.Item.Rid, Mediaset.Item>>
}

interface Props {
    editor:   Editor
    children: ReactNode
}

const MentionsContext = createContext<Mentions | null>(null)



// Looks up everything the document mentions at once, rather than each mention on its own.
export function MentionsProvider({ editor, children }: Props) {

    const mentioned = useEditorState({
        editor,
        selector: ({ editor }) => getMentioned(editor),
    })

    // useWith would drop the names on screen each time a mention is added and the key changes.
    const resources = useQuery({
        ...LibrarySDK.query.resources(mentioned.resourceRids),
        placeholderData: keepPreviousData,
    })

    const objects = useQuery({
        ...OntologySDK.query.wayfinder.objects({ starts: mentioned.objects }),
        placeholderData: keepPreviousData,
        select:          getObjectsByKey,
    })

    const types = useQuery({
        ...OntologySDK.query.objectTypeMetasByRid(mentioned.objectTypeRids),
        enabled:         mentioned.objectTypeRids.length > 0,
        placeholderData: keepPreviousData,
    })

    const media = useQuery({
        ...MediasetsSDK.query.items(mentioned.itemRids),
        placeholderData: keepPreviousData,
    })

    return (
        <MentionsContext value={{ resources, objects, types, media }}>
            {children}
        </MentionsContext>
    )
}



export function useMentions(): Mentions {

    const mentions = useContext(MentionsContext)

    if (!mentions)
        throw new Error('A mention renders inside MentionsProvider')

    return mentions
}



function getObjectsByKey({ items }: Ontology.API.Wayfinder.GetObjects.Response) {

    const objects: Record<string, Ontology.Object.Instance> = {}

    for (const item of items)
        objects[Reference.getKey(item.object)] = item

    return objects
}



// Sorted, so moving a mention within the document doesn't look it up again.
function getMentioned(editor: Editor) {

    const resourceRids   = new Set<Library.Resource.Rid>()
    const objectTypeRids = new Set<ObjectType.Rid>()
    const itemRids       = new Set<Mediaset.Item.Rid>()
    const objects: Record<string, Reference> = {}

    editor.state.doc.descendants(node => {
        if (node.type.name === 'resourceMention')
            resourceRids.add(node.attrs.rid)

        if (node.type.name === 'mediaMention' || node.type.name === 'mediaFigure')
            itemRids.add(node.attrs.itemRid)

        if (node.type.name === 'objectMention') {
            const { objectTypeRid, primaryKey } = node.attrs as Reference

            objectTypeRids.add(objectTypeRid)
            objects[Reference.getKey({ objectTypeRid, primaryKey })] = { objectTypeRid, primaryKey }
        }
    })

    return {
        resourceRids:   [...resourceRids].sort(),
        objectTypeRids: [...objectTypeRids].sort(),
        itemRids:       [...itemRids].sort(),
        objects:        Object.keys(objects).sort().map(key => objects[key]),
    }
}
