import { ViewOptions as ItemViewOptions } from '@/components/ViewOptions'
import { useLibraryExplorer } from '../root'



export function ViewOptions() {
    const view = useLibraryExplorer()

    return <ItemViewOptions {...view} />
}
