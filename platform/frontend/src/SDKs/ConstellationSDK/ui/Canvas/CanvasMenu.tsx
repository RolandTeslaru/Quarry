import { useEffect, type ReactElement } from 'react'
import { Foundations, Graph } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { ConstellationSDK } from '../../sdk'
import { useCanvasActions } from './actions'
import { Relationships } from './Relationships'

export type MenuTarget = 'canvas' | 'selection' | Graph.Edge.Id

interface Props {
    target:   MenuTarget
    fit:      () => void
    inspect:  (id: Graph.Edge.Id) => void
    children: ReactElement
}

interface Command {
    label:     string
    icon:      IconName
    shortcut:  string
    disabled?: boolean
    run:       () => void
}

const MOD = /Mac|iPad|iPhone/.test(navigator.platform) ? '⌘' : 'Ctrl'



export function CanvasMenu({ target, fit, inspect, children }: Props) {

    const actions = useCanvasActions()
    const { rid, starts, pending } = actions

    const { nodes, edges } = ConstellationSDK.useStore(state => state.documents[rid])

    const empty = !Object.keys(nodes).length
    const edge  = target === 'canvas' || target === 'selection' ? undefined : edges[target]

    function selectEndpoints(connection: ConstellationSDK.Edge) {
        const endpoints = new Set([connection.sourceRid, connection.targetRid])

        ConstellationSDK.actions.graph.select(rid, endpoints)
    }

    function selectAll() {
        ConstellationSDK.actions.graph.select(rid, Foundations.getKeys(nodes))
    }

    const commands = {
        add: {
            icon:     'plus',
            label:    'Add objects…',
            shortcut: 'A',
            run:      actions.add,
        },
        selectAll: {
            icon:     'multi-select',
            label:    'Select all',
            shortcut: 'Mod+A',
            disabled: empty,
            run:      selectAll,
        },
        fit: {
            icon:     'zoom-to-fit',
            label:    'Fit graph',
            shortcut: 'F',
            disabled: empty,
            run:      fit,
        },
        arrange: {
            icon:     'layout-auto',
            label:    'Layout',
            shortcut: 'Shift+F',
            disabled: empty,
            run:      actions.arrange,
        },
        all: {
            icon:     'graph',
            label:    'All linked objects',
            shortcut: 'E',
            disabled: !starts.length || pending,
            run:      () => actions.follow('all'),
        },
        canvas: {
            icon:     'link',
            label:    'Links to objects on canvas',
            shortcut: 'Mod+Alt+S',
            disabled: !starts.length || pending,
            run:      () => actions.follow('canvas'),
        },
        shortest: {
            icon:     'path',
            label:    'Shortest path',
            shortcut: 'P',
            disabled: starts.length !== 2 || pending,
            run:      () => actions.follow('shortest'),
        },
        inspect: {
            icon:     'properties',
            label:    'Show properties',
            shortcut: 'I',
            disabled: !starts.length,
            run:      actions.inspect,
        },
        linked: {
            icon:     'selection',
            label:    'Select linked objects',
            shortcut: 'L',
            disabled: !starts.length,
            run:      () => actions.linked(false),
        },
        extend: {
            icon:     'selection-box-add',
            label:    'Include linked objects',
            shortcut: 'Shift+L',
            disabled: !starts.length,
            run:      () => actions.linked(true),
        },
    } satisfies Record<string, Command>

    useEffect(() => {
        function keyDown(event: KeyboardEvent) {
            if (event.defaultPrevented || event.repeat)
                return

            const element = event.target
            if (element instanceof Element && element.closest(
                'input, textarea, select, [contenteditable], [role=dialog], [role=menu], [role=listbox], [role=combobox]',
            ))
                return

            const keys: string[] = []

            if (event.metaKey || event.ctrlKey)
                keys.push('Mod')
            if (event.altKey)
                keys.push('Alt')
            if (event.shiftKey)
                keys.push('Shift')

            keys.push(event.code.replace(/^Key/, ''))

            const shortcut = keys.join('+')
            const command: Command | undefined = shortcut === 'Mod+Shift+S'
                ? commands.all
                : Object.values(commands).find(item => item.shortcut === shortcut)

            if (!command)
                return

            event.preventDefault()

            if (!command.disabled)
                command.run()
        }

        window.addEventListener('keydown', keyDown)
        return () => window.removeEventListener('keydown', keyDown)
    })

    return (
        <ContextMenu.Root>
            <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
            <ContextMenu.Content className='w-64'>
                {target === 'selection' && starts.length > 0 && (
                    <>
                        <ContextMenu.Sub>
                            <ContextMenu.SubTrigger icon={<Icon name='graph' />}>
                                Explore Around
                            </ContextMenu.SubTrigger>
                            <ContextMenu.SubContent className='w-80 max-h-(--radix-context-menu-content-available-height) overflow-y-auto'>
                                <CommandItem command={commands.all} />
                                {starts.length === 2 && <CommandItem command={commands.shortest} />}
                                {starts.length > 1 && (
                                    <ContextMenu.Item disabled={pending} onSelect={() => actions.follow('shared')}>
                                        <Icon name='people' />
                                        Shared neighbors
                                    </ContextMenu.Item>
                                )}
                                <CommandItem command={commands.canvas} />
                                <ContextMenu.Separator />
                                <Relationships />
                                <ContextMenu.Item onSelect={actions.explore}>
                                    <Icon name='path-search' />
                                    Browse relationships…
                                </ContextMenu.Item>
                            </ContextMenu.SubContent>
                        </ContextMenu.Sub>
                        <ContextMenu.Separator />
                        <CommandItem command={commands.inspect} />
                        <CommandItem command={commands.linked} />
                        <CommandItem command={commands.extend} />
                        <ContextMenu.Separator />
                        <ContextMenu.Item onSelect={actions.remove}>
                            <Icon name='trash' />
                            Remove from canvas
                            <ContextMenu.Shortcut>Delete</ContextMenu.Shortcut>
                        </ContextMenu.Item>
                    </>
                )}

                {edge && (
                    <>
                        <ContextMenu.Item onSelect={() => inspect(Graph.Edge.getId(edge))}>
                            <Icon name='properties' />
                            Show relationship
                        </ContextMenu.Item>
                        <ContextMenu.Item onSelect={() => selectEndpoints(edge)}>
                            <Icon name='multi-select' />
                            Select both endpoints
                        </ContextMenu.Item>
                    </>
                )}

                {target === 'canvas' && (
                    <>
                        <CommandItem command={commands.add} />
                        <ContextMenu.Item onSelect={() => ConstellationSDK.dialogs.object.openAdd({ rid })}>
                            <Icon name='key' />
                            Add by primary key…
                        </ContextMenu.Item>
                        <ContextMenu.Separator />
                        <CommandItem command={commands.selectAll} />
                        <CommandItem command={commands.fit} />
                        <CommandItem command={commands.arrange} />
                    </>
                )}
            </ContextMenu.Content>
        </ContextMenu.Root>
    )
}



function CommandItem({ command }: { command: Command }) {
    return (
        <ContextMenu.Item disabled={command.disabled} onSelect={command.run}>
            <Icon name={command.icon} />
            {command.label}
            <ContextMenu.Shortcut className='pl-3 tracking-normal'>
                {command.shortcut.replace('Mod', MOD)}
            </ContextMenu.Shortcut>
        </ContextMenu.Item>
    )
}
