// Icons Blueprint doesn't have, drawn on its two grids (`outline` 16 px, `classic` 20 px) so `Icon` draws them like its own.
//
//   anvil   "Anvil" by Masrur Mahmood, from the Noun Project (CC BY 3.0): Forge, and building with it
export const customIcons = {
    'anvil': {
        outline: ['M0 4.182h4.923V3.78H16v0.704c0 0-5.275 0.308-5.275 3.516 0 3.208 2.939 3.416 2.939 3.416v0.804H3.868v-0.804c0 0 2.637-0.163 2.637-2.361 0-2.198-2.816-2.11-2.816-2.11C0.703 6.945 0 4.182 0 4.182z'],
        classic: ['M0 5.228h6.154V4.725H20v0.879c0 0-6.593 0.386-6.593 4.396 0 4.01 3.674 4.27 3.673 4.27v1.005H4.835v-1.005c0 0 3.297-0.204 3.297-2.951 0-2.748-3.521-2.637-3.521-2.638C0.879 8.681 0 5.228 0 5.228z'],
    },
} as const satisfies Record<string, Record<'outline' | 'classic', readonly string[]>>

export type CustomIconName = keyof typeof customIcons
