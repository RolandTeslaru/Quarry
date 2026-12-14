import type { Mediaset } from '@quarry/shared/domain'



export function getGallery(version: Mediaset.Version | undefined, search: string) {

    const filter = search.trim().toLowerCase()
    const files  = version?.items ?? []
    const items  = filter ? files.filter(item => item.logicalPath.toLowerCase().includes(filter)) : files

    const positions: Record<Mediaset.Item.Rid, number> = {}

    items.forEach((item, index) => {
        positions[item.rid] = index
    })

    return {
        items,
        positions,
    }
}
