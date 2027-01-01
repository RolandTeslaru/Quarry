import type { ReactNode } from 'react'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { cn } from '@quarry/standard-ui/utils/cn'
import { useViewOptions } from '@/hooks/useViewOptions'
import { Content } from './Content'
import { Footer } from './Footer'
import { Header } from './Header'
import { Inspector } from './Inspector'
import { Sidebar } from './Sidebar'
import { ObjectSelectorContext } from './sdk/context'
import { ObjectSelectorProvider } from './sdk/context-provider'
import type { ObjectSelectorOptions } from './sdk/options'

const SIDEBAR = `min-w-0 shrink-0 overflow-hidden p-0
    transition-[filter,width]! duration-200! ease-out! motion-reduce:transition-none!`



let opened = 0



// Each has its own id, as one can open from another's filters. With the same id, it would take over the first.
export function openObjectSelectorDialog(options: ObjectSelectorOptions) {
    DialogSDK.actions.push(`select-objects-${++opened}`, dialog => (
        <ObjectSelectorProvider options={options} onClose={() => DialogSDK.actions.pop(dialog.entry.dialogId)}>
            <ObjectSelectorDialog {...dialog} />
        </ObjectSelectorProvider>
    ))
}



// Filters on the left, the objects in the middle, and the one you click on the right.
function ObjectSelectorDialog(dialog: DialogSDK.TemplateProps) {

    const viewOptions = useViewOptions('quarry.ontology.object-selector', 'list')

    return (
        <Layout dialog={dialog}>
            <Header viewOptions={viewOptions} />
            <Content viewOptions={viewOptions} />
            <Footer />
        </Layout>
    )
}



interface LayoutProps {
    dialog:   DialogSDK.TemplateProps
    children: ReactNode
}



// Sizes the sidebars. Apart from the rest, so opening one doesn't draw the list again.
function Layout({ dialog, children }: LayoutProps) {

    const [showsFilters, detailsOpen] = ObjectSelectorContext.useStore(s => [
        s.currentTab === 'all' && s.selectors.searchRequest(s).filters.length > 0,
        s.detailsOpen,
    ])

    return (
        <DialogSDK.TripleSplitTemplate
            {...dialog}
            className='h-[min(40rem,calc(100dvh-4rem))] w-max [--panel-width:min(21rem,27vw)]'
            leftSidebarClassName={cn(
                SIDEBAR,
                'w-[min(17rem,24vw)] gap-0',
                showsFilters && 'w-(--panel-width)',
            )}
            contentClassName={cn(
                '@container w-[58rem] max-w-[calc(100vw-2rem-2*var(--panel-width))] flex-none gap-0 p-0',
                !detailsOpen && 'rounded-r-xl border-r',
            )}
            rightSidebarClassName={cn(
                SIDEBAR,
                detailsOpen && 'w-(--panel-width)',
                !detailsOpen && 'w-0 border-0',
            )}
            leftSidebarRenderer={() => <Sidebar />}
            rightSidebarRenderer={() => <Inspector />}
        >
            {children}
        </DialogSDK.TripleSplitTemplate>
    )
}
