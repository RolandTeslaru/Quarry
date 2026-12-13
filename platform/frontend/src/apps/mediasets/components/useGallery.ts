import { useMemo, useRef, useState, type MouseEvent } from 'react'
import type { Mediaset } from '@quarry/shared/domain'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { MediasetViewerSDK } from '@/SDKs/MediasetViewerSDK/sdk'



export function useGallery(version: Mediaset.Version | undefined, search: string) {

    const [selected, setSelected] = useState<Mediaset.Item.Rid>()
    const clickedItem = useRef<Mediaset.Item.Rid>(undefined)

    const { items, positions } = useMemo(
        () => MediasetViewerSDK.selectors.getGallery(version, search),
        [version, search],
    )

    const selection = selected && items[positions[selected]]

    function select(item: Mediaset.Item) {
        clickedItem.current = item.rid
        setSelected(item.rid)
    }

    function preview(index: number) {
        MediasetsSDK.dialogs.item.openPreview({
            items,
            index,
        })
    }

    // Opening details can move another tile or the sidebar under the second click.
    function handleClickCapture(event: MouseEvent) {
        const first = clickedItem.current
        clickedItem.current = undefined

        if (event.detail === 2 && selection && selection.rid === first) {
            event.stopPropagation()
            event.preventDefault()
            preview(positions[first])
        }
    }

    return {
        items,
        selection,
        select,
        preview,
        handleClickCapture,
        clearSelection: () => setSelected(undefined),
        previewItem:    (item: Mediaset.Item) => preview(positions[item.rid]),
    }
}
