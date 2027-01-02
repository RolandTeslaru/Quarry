import type { ComponentType } from 'react'
import type { SampleId, Theme } from '../catalog'
import { Preview, type PreviewExampleProps } from './Preview'
import { BlueprintColorSheet } from './BlueprintColorSheet'
import { blueprintControls } from './blueprint-controls'
import { blueprintOverlays } from './blueprint-overlays'
import { blueprintContent } from './blueprint-content'
import { Icons } from '@blueprintjs/icons'
import blueprintStyles from './blueprint.css?inline'

// Blueprint's own drawings, all in one file: its default loads each by a path Vite can't follow.
Icons.setLoaderOptions({ loader: 'all' })

const examples: Record<SampleId, ComponentType<PreviewExampleProps>> = {
    colors: BlueprintColorSheet,
    ...blueprintControls,
    ...blueprintOverlays,
    ...blueprintContent,
}

interface Props {
    theme: Theme
    filter: string
}

export function BlueprintPreview({ theme, filter }: Props) {
    return (
        <>
            <style>{blueprintStyles}</style>
            <Preview library='blueprint' theme={theme} filter={filter} examples={examples} />
        </>
    )
}
