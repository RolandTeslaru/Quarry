interface Page {
    nextOffset: number | null
}



/** Every page of a list, one after another: for what has to know all of it, not show it. */
export async function getEveryPage<T extends Page>(getPage: (offset: number) => Promise<T>): Promise<T[]> {
    const pages: T[] = []

    let offset: number | null = 0

    while (offset !== null) {
        const page: T = await getPage(offset)

        pages.push(page)
        offset = page.nextOffset
    }

    return pages
}
