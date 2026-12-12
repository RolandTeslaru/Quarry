import { App as Base } from '@/AppKit'
import { Overlay, StatusBar, TitleBar, ViewBar } from './layout'

export const App = {
    Root:         Base.Root,
    Nav:          Base.Nav,
    LeftNav:      Base.LeftNav,
    useApp:       Base.useApp,
    Content:      Base.Content,
    LeftSidebar:  Base.LeftSidebar,
    RightSidebar: Base.RightSidebar,
    Overlay,
    TitleBar,
    ViewBar,
    StatusBar,
}
