import { useFieldArray, useFormContext } from 'react-hook-form'
import { Ontology, type Dataset } from '@quarry/shared/domain'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import type { PropertiesInput } from './form'



export function useProperties(datasetRid: Dataset.Rid) {

    const form       = useFormContext<PropertiesInput>()
    const properties = useFieldArray({
        control: form.control,
        name:    'properties',
    })

    const [, [versionRequest]] = DatasetsSDK.useWith(
        () => null,
        query => [query.dataset.getVersion(datasetRid)],
    )

    const columns: Record<string, Ontology.Property.Type> = {}

    for (const column of versionRequest.data?.version.schema?.columns ?? []) {
        const type = Ontology.Property.getTypeOf(column.type)

        if (type)
            columns[column.name] = type
    }

    const rows     = form.watch('properties')
    const mapped   = new Set(rows.map(row => row.column))
    const unmapped = Object.keys(columns).filter(column => !mapped.has(column))

    function selectColumn(index: number, column: string) {

        const { column: previous, displayName, apiName } = form.getValues(`properties.${index}`)

        form.setValue(`properties.${index}.type`, columns[column])

        if (displayName === Ontology.Naming.getDisplayName(previous))
            form.setValue(`properties.${index}.displayName`, Ontology.Naming.getDisplayName(column))

        if (apiName === Ontology.Naming.getCamelCase(previous))
            form.setValue(`properties.${index}.apiName`, Ontology.Naming.getCamelCase(column))

        form.setValue(`properties.${index}.column`, column, {
            shouldDirty:    true,
            shouldValidate: true,
        })
    }

    function getRow(column: string) {
        return {
            rowId:       crypto.randomUUID(),
            column,
            type:        columns[column] ?? 'string',
            displayName: Ontology.Naming.getDisplayName(column),
            apiName:     Ontology.Naming.getCamelCase(column),
            description: null,
        }
    }

    function addProperty() {
        properties.append(getRow(unmapped[0] ?? ''), { shouldFocus: false })
    }

    function addAllColumns() {
        properties.append(unmapped.map(getRow), { shouldFocus: false })
    }

    return {
        form,
        properties,
        columns,
        rows,
        versionRequest,
        unmapped,
        selectColumn,
        addAllColumns,
        addProperty,
    }
}
