import { useNavigate } from '@tanstack/react-router'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { ObjectTypeFilter } from './ObjectTypeFilter'
import { ObjectTypeName } from './ObjectTypeName'

const COLUMNS: DataListView.Column<Ontology.API.LinkType.List.Request>[] = [
    { label: 'From' },
    { label: 'Link', sort: 'displayName', className: 'w-36' },
    { label: 'To', className: 'w-59' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-32' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]



/** Link types, read as a sentence: Company, Owns, Vessel. Two object types can be linked in several ways. */
export function LinkTypeTable() {
    const navigate = useNavigate()
    const list     = DataListView.useList(Ontology.API.LinkType.List.Request, { includeObjectTypeMetas: true })

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.linkType.list(list.params)],
    )

    const { match } = list.params

    let from: Ontology.ObjectType.Rid[] = []
    let to:   Ontology.ObjectType.Rid[] = []

    let emptyText = 'No link types yet.'

    if (match && match.type === 'directional') {
        from      = match.fromObjectTypeRids ?? []
        to        = match.toObjectTypeRids ?? []
        emptyText = 'No link types between these object types.'
    }

    // An end without object types isn't filtered.
    function handleEndsChange(from: Ontology.ObjectType.Rid[], to: Ontology.ObjectType.Rid[]) {

        if (!from.length && !to.length)
            return list.set({ match: undefined })

        const ends: Ontology.API.LinkType.List.Match = {
            type:      'directional',
            direction: 'forward',
        }

        if (from.length)
            ends.fromObjectTypeRids = from

        if (to.length)
            ends.toObjectTypeRids = to

        list.set({ match: ends })
    }

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Toolbar>
                <ObjectTypeFilter
                    label='From'
                    value={from}
                    onChange={rids => handleEndsChange(rids, to)}
                />
                <ObjectTypeFilter
                    label='To'
                    value={to}
                    onChange={rids => handleEndsChange(from, rids)}
                />
            </DataListView.Toolbar>

            <DataListView.Table
                onCard
                aria-label='Link types'
                request={request}
                columns={COLUMNS}
                empty={emptyText}
            >
                {(linkType, { objectTypes = {} }) => (
                    <ListView.Row
                        key={linkType.rid}
                        onClick={() => void navigate({ to: '/ontology-studio/link-types/$rid', params: { rid: linkType.rid } })}
                    >
                        <ListView.Cell>
                            <ObjectTypeName objectType={objectTypes[linkType.sides.from.objectTypeRid]} />
                        </ListView.Cell>
                        <ListView.Cell secondary>{linkType.sides.from.displayName}</ListView.Cell>
                        <ListView.Cell>
                            <ObjectTypeName objectType={objectTypes[linkType.sides.to.objectTypeRid]} />
                        </ListView.Cell>
                        <ListView.Cell secondary><DateTime relative value={linkType.updatedAt} /></ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <LinkTypeMenu linkType={linkType} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}



interface LinkTypeMenuProps {
    linkType: Ontology.LinkType
}



/** What a row offers: opening it, and trashing it. */
function LinkTypeMenu({ linkType }: LinkTypeMenuProps) {
    const navigate = useNavigate()

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${linkType.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item
                    onSelect={() => void navigate({ to: '/ontology-studio/link-types/$rid', params: { rid: linkType.rid } })}
                >
                    <Icon name='document-open' />
                    Open
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={() => OntologySDK.dialogs.linkType.openTrash(linkType)}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}
