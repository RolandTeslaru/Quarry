import type { Architecture } from '@quarry/shared/domain'
import type { IconName } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { ArchitectureSDK } from '../../sdk'
import { LAYOUTS, SPACING_STEPS, type SchemaMapLayout } from '../SchemaMap/layouts'

type Kind = Architecture.SchemaMap.Reference.Kind

const LAYOUT_NAMES = Object.keys(LAYOUTS) as SchemaMapLayout[]

const KINDS: Record<Kind, { label: string; icon: IconName }> = {
    'foreign-key': { label: 'Foreign keys', icon: 'key' },
    'subtype':     { label: 'Subtypes of library resources (dashed)', icon: 'inheritance' },
    'rid':         { label: 'RID references with no foreign key (dotted)', icon: 'link' },
}

const KIND_NAMES = Object.keys(KINDS) as Kind[]

/** The map's tools, under the nav: how the tables are laid out and how far apart, and which kinds of reference are drawn. */
export function SchemaMapToolbar() {
    const [layout, spacing, isMoving, hiddenKinds] = ArchitectureSDK.useStore(state => [
        state.layout,
        state.spacing,
        state.isMoving,
        state.hiddenKinds,
    ])

    return (
        <App.Float.Toolbar.Root aria-label='Map tools'>
            <App.Float.Toolbar.Group label='Layout'>
                {LAYOUT_NAMES.map(name => (
                    <App.Float.Toolbar.Button
                        key={name}
                        icon={LAYOUTS[name].icon}
                        label={LAYOUTS[name].label}
                        active={layout === name}
                        onClick={() => ArchitectureSDK.actions.schemaMap.setLayout(name)}
                    />
                ))}
            </App.Float.Toolbar.Group>
            <App.Float.Toolbar.Group label={`Spacing ×${spacing}`}>
                <App.Float.Toolbar.Button
                    icon='minimize'
                    label='Tighter'
                    disabled={spacing === SPACING_STEPS[0]}
                    onClick={() => ArchitectureSDK.actions.schemaMap.stepSpacing(-1)}
                />
                <App.Float.Toolbar.Button
                    icon='maximize'
                    label='Looser'
                    disabled={spacing === SPACING_STEPS.at(-1)}
                    onClick={() => ArchitectureSDK.actions.schemaMap.stepSpacing(1)}
                />
            </App.Float.Toolbar.Group>
            <App.Float.Toolbar.Group label='References'>
                {KIND_NAMES.map(kind => (
                    <App.Float.Toolbar.Button
                        key={kind}
                        icon={KINDS[kind].icon}
                        label={KINDS[kind].label}
                        active={!hiddenKinds.has(kind)}
                        onClick={() => ArchitectureSDK.actions.schemaMap.toggleKind(kind)}
                    />
                ))}
                <App.Float.Toolbar.Button
                    icon='play'
                    label='Moving dots: which way each reference points'
                    active={isMoving}
                    onClick={() => ArchitectureSDK.actions.schemaMap.toggleMoving()}
                />
            </App.Float.Toolbar.Group>
        </App.Float.Toolbar.Root>
    )
}
