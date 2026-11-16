// Paste into javascript_tool. Lists every distinct text style on the page (or inside SCOPE) with sample text,
// most used first. A healthy screen has few rows: one size per role, two text colours.
(() => {
    const SCOPE = document.querySelector('[role=dialog]') ?? document.body
    const styles = {}
    const walker = document.createTreeWalker(SCOPE, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent.trim()
        const el = node.parentElement
        if (!text || !el || !el.getClientRects().length) continue
        const s = getComputedStyle(el)
        const font = s.fontFamily.split(',')[0].replaceAll('"', '')
        const key = [font, s.fontSize, s.fontWeight, s.lineHeight, s.color].join(' | ')
        styles[key] ??= { count: 0, samples: [] }
        styles[key].count += 1
        if (styles[key].samples.length < 4) styles[key].samples.push(text.slice(0, 32))
    }
    return Object.entries(styles)
        .sort((a, b) => b[1].count - a[1].count)
        .map(([key, { count, samples }]) => `${count}× ${key}  ←  ${samples.join(' · ')}`)
        .join('\n')
})()
