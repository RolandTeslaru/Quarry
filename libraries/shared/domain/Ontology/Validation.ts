import { z } from "zod"
import type { TabularSchema } from "../Catalog/TabularSchema"
import { Foundations } from "../Foundations"
import type { ActionType as ActionTypeD } from "./ActionType"
import { LinkType as LinkTypeD } from "./LinkType"
import type { ObjectType as ObjectTypeD } from "./ObjectType"
import { Property } from "./Property"
import type { Kinetic } from "./api/kinetic"

/**
 * Types checked against the datasets and object types they name (docs/design/ontology.md §6): when saved,
 * a definition must fit (`validate`, a sentence per problem); when read, each mapping gets its health,
 * since a dataset's schema can change after a type is saved (`getMappingHealth`, never stored).
 */
export namespace Validation {

    /** Whether a column, or a key, still reads as what the type says. */
    export const MappingHealth = z.enum(["ok", "missing-column", "incompatible-type"])
    export type  MappingHealth = z.infer<typeof MappingHealth>

    /** Whether a column of this type can back a property of that type. Exact matches only, for now: a `decimal` property takes any `decimal(p,s)`. */
    export function isCompatible(type: Property.Type, columnType: TabularSchema.Type): boolean {
        if (type === "decimal")
            return columnType.startsWith("decimal(")

        return type === columnType
    }

    /** A column of a dataset's schema read as a property of this type. No schema (no data, raw files, no access) reads as missing. */
    export function getColumnHealth(type: Property.Type, column: string, schema: TabularSchema | null): MappingHealth {
        if (!schema)
            return "missing-column"

        for (const candidate of schema.columns)
            if (candidate.name === column)
                return isCompatible(type, candidate.type) ? "ok" : "incompatible-type"

        return "missing-column"
    }

    export namespace ObjectType {

        /** Each property's health, against the backing dataset's schema. */
        export const MappingHealth = z.record(Property.ApiName, Validation.MappingHealth)
        export type  MappingHealth = z.infer<typeof MappingHealth>

        export function getMappingHealth(objectType: Pick<ObjectTypeD, "properties">, schema: TabularSchema | null): MappingHealth {
            const health: MappingHealth = {}

            for (const [apiName, property] of Foundations.getEntries(objectType.properties))
                health[apiName] = getColumnHealth(property.type, property.column, schema)

            return health
        }

        /**
         * Why a definition can't be saved against its backing dataset's schema, one sentence each; none if it
         * can. The data itself (a unique, non-null primary key) is the indexer's business.
         */
        export function validate(definition: Pick<ObjectTypeD, "primaryKey" | "titleProperty" | "properties">, schema: TabularSchema | null): string[] {
            const problems: string[] = []

            if (!schema)
                problems.push("The backing dataset has no columns: it has no data yet, holds raw files, or can't be read")

            const health = getMappingHealth(definition, schema)

            for (const apiName of Foundations.getKeys(health)) {
                const column = definition.properties[apiName].column

                if (schema && health[apiName] === "missing-column")
                    problems.push(`${apiName}: the backing dataset has no column ${column}`)

                if (health[apiName] === "incompatible-type")
                    problems.push(`${apiName}: column ${column} isn't a ${definition.properties[apiName].type}`)
            }

            const primaryKey = definition.properties[definition.primaryKey]

            if (!primaryKey)
                problems.push(`The primary key ${definition.primaryKey} isn't one of its properties`)
            else if (!Property.PRIMARY_KEY_TYPES.includes(primaryKey.type))
                problems.push(`The primary key ${definition.primaryKey} is a ${primaryKey.type}: it must be a ${Property.PRIMARY_KEY_TYPES.join(", ")}`)

            if (!definition.properties[definition.titleProperty])
                problems.push(`The title ${definition.titleProperty} isn't one of its properties`)

            return problems
        }
    }

    export namespace LinkType {

        /**
         * The health of what backs it: the foreign key (`foreignKey`), or the join dataset's columns or the
         * intermediary type's foreign keys (`a`, `b`).
         */
        export const MappingHealth = z.partialRecord(z.enum(["a", "b", "foreignKey"]), Validation.MappingHealth)
        export type  MappingHealth = z.infer<typeof MappingHealth>

        /** What a link type is checked against: the object types it names that the reader can see, and its join dataset's schema. */
        export interface Context {
            objectTypes:       Record<ObjectTypeD.Rid, ObjectTypeD>
            joinDatasetSchema: TabularSchema | null
        }

        /** What backs the link, checked against the object types and dataset it names now. One that's missing reads as missing. */
        export function getMappingHealth(definition: Pick<LinkTypeD, "sides" | "backing">, context: Context): MappingHealth {
            const health: MappingHealth = {}
            const keyTypes: Partial<Record<LinkTypeD.SideKey, Property.Type>> = {}

            // Each side's primary key type: what the backing must hold.
            for (const side of LinkTypeD.SideKey.options) {
                const objectType = context.objectTypes[definition.sides[side].objectTypeRid]
                const key = objectType?.properties[objectType.primaryKey]

                if (key)
                    keyTypes[side] = key.type
            }

            const backing = definition.backing

            if (backing.kind === "foreign-key") {
                const holder = context.objectTypes[definition.sides[backing.foreignKey.side].objectTypeRid]
                const property = holder?.properties[backing.foreignKey.property]

                health.foreignKey = getKeyHealth(property, keyTypes[LinkTypeD.getOtherSide(backing.foreignKey.side)])
            }

            if (backing.kind === "dataset")
                for (const side of LinkTypeD.SideKey.options) {
                    const keyType = keyTypes[side]

                    if (keyType)
                        health[side] = getColumnHealth(keyType, backing.columns[side], context.joinDatasetSchema)
                    else
                        health[side] = "missing-column"
                }

            if (backing.kind === "object") {
                const intermediary = context.objectTypes[backing.objectTypeRid]

                for (const side of LinkTypeD.SideKey.options)
                    health[side] = getKeyHealth(intermediary?.properties[backing.foreignKeys[side]], keyTypes[side])
            }

            return health
        }

        /** Whether a property holds keys of this type: it, or the key, missing reads as missing. */
        function getKeyHealth(property: Property | undefined, keyType: Property.Type | undefined): Validation.MappingHealth {
            if (!property || !keyType)
                return "missing-column"

            if (property.type !== keyType)
                return "incompatible-type"

            return "ok"
        }

        /**
         * Why a definition can't be saved, one sentence each; none if it can. `takenApiNames`: each object type's
         * link-side API names from its other link types — its properties' come from `context.objectTypes`.
         */
        export function validate(
            definition:    Pick<LinkTypeD, "sides" | "backing">,
            context:       Context,
            takenApiNames: Record<ObjectTypeD.Rid, Set<string>>,
        ): string[] {
            const problems: string[] = []
            const { sides, backing } = definition

            if (backing.kind === "foreign-key" && sides[backing.foreignKey.side].cardinality !== "one")
                problems.push(`Side ${backing.foreignKey.side} holds the foreign key, so it leads to one object`)

            if (backing.kind !== "foreign-key" && (sides.a.cardinality !== "many" || sides.b.cardinality !== "many"))
                problems.push("A link backed by a join dataset or an intermediary object type leads to many objects on both sides")

            if (sides.a.objectTypeRid === sides.b.objectTypeRid && sides.a.apiName === sides.b.apiName)
                problems.push(`Both sides of a link from an object type to itself are named ${sides.a.apiName}`)

            // A side's name sits beside its object type's properties and other links: `officer.entities` means one thing.
            for (const side of LinkTypeD.SideKey.options) {
                const { objectTypeRid, apiName } = sides[side]

                if (takenApiNames[objectTypeRid]?.has(apiName))
                    problems.push(`Side ${side}: another link of its object type is already named ${apiName}`)

                const objectType = context.objectTypes[objectTypeRid]

                if (objectType && apiName in objectType.properties)
                    problems.push(`Side ${side}: its object type has a property named ${apiName}`)
            }

            const health = getMappingHealth(definition, context)

            for (const key of Object.keys(health) as (keyof MappingHealth)[]) {
                if (health[key] === "missing-column")
                    problems.push(`${key}: not there, or the side's object type has no primary key`)

                if (health[key] === "incompatible-type")
                    problems.push(`${key}: not the same type as the primary key it points at`)
            }

            return problems
        }
    }



    // ─── Action type ────────────────────────────────────────────────────────
    // Checked against the object types its effects write when saved. In order: each object type's own mapping health,
    // that it creates one object at most, then each effect against its object type: its object parameter, each
    // mapping, the primary key.
    export namespace ActionType {

        // What an action type is checked against: every object type its effects write, and each one's mapping health.
        export interface Context {
            objectTypes:   Record<ObjectTypeD.Rid, ObjectTypeD>
            mappingHealth: Record<ObjectTypeD.Rid, ObjectType.MappingHealth>
        }

        // Why a definition can't be saved against its object types, one sentence each; none if it can.
        export function validate(definition: ActionTypeD.Definition, context: Context): string[] {

            const { parameters, effects } = definition
            const { objectTypes, mappingHealth } = context

            const healthProblems = Object.values(objectTypes).flatMap(
                (objectType) => validateObjectTypeHealth(objectType, mappingHealth[objectType.rid]),
            )

            const effectProblems = effects.flatMap(
                (effect) => validateEffect(parameters, effect, objectTypes[effect.objectTypeRid]),
            )

            return [
                ...healthProblems,
                ...validateCreates(effects),
                ...effectProblems,
            ]
        }



        // One effect against the object type it writes.
        function validateEffect(parameters: ActionTypeD["parameters"], effect: ActionTypeD.Effect, objectType: ObjectTypeD): string[] {

            return [
                ...validateObjectParameter(parameters, effect),
                ...validateMappings(parameters, effect, objectType),
                ...validatePrimaryKey(effect, objectType),
            ]
        }



        // An action type has one create at most.
        function validateCreates(effects: ActionTypeD.Effect[]): string[] {

            const creates = effects.filter((effect) => effect.kind === "create")

            if (creates.length > 1)
                return [`It has ${creates.length} create effects: an action type has one at most`]

            return []
        }



        // An action writes through its object type's properties: each must still read from its backing dataset.
        function validateObjectTypeHealth(objectType: ObjectTypeD, mappingHealth: ObjectType.MappingHealth): string[] {

            const problems: string[] = []

            for (const [apiName, health] of Foundations.getEntries(mappingHealth))
                if (health !== "ok")
                    problems.push(`${objectType.apiName}.${apiName} isn't healthy: ${health}`)

            return problems
        }



        // Modify, delete and create-or-modify pick their object with an object parameter: required, except where
        // leaving it empty means create.
        function validateObjectParameter(parameters: ActionTypeD["parameters"], effect: ActionTypeD.Effect): string[] {

            if (effect.kind === "create")
                return []

            const { objectParameter } = effect
            const parameter = parameters[objectParameter]

            if (!parameter)
                return [`The object parameter ${objectParameter} isn't one of its parameters`]

            if (parameter.type !== "objectRef")
                return [`The object parameter ${objectParameter} is a ${parameter.type}: it must be an objectRef`]

            if (parameter.objectTypeRid !== effect.objectTypeRid)
                return [`The object parameter ${objectParameter} picks another object type than its ${effect.kind} effect writes`]

            if (effect.kind === "create-or-modify" && parameter.required)
                return [`The object parameter ${objectParameter} must be optional: leaving it empty creates an object`]

            if (effect.kind !== "create-or-modify" && !parameter.required)
                return [`The object parameter ${objectParameter} must be required`]

            return []
        }



        // Each mapped property is the object type's, and what it's mapped to fits it.
        function validateMappings(parameters: ActionTypeD["parameters"], effect: ActionTypeD.Effect, objectType: ObjectTypeD): string[] {

            if (effect.kind === "delete")
                return []

            const problems: string[] = []

            for (const [apiName, mapping] of Foundations.getEntries(effect.mappings)) {
                const property = objectType.properties[apiName]

                if (!property) {
                    problems.push(`${apiName} isn't a property of ${objectType.apiName}`)
                    continue
                }

                const isPrimaryKey = apiName === objectType.primaryKey
                const problem = getMappingProblem(mapping, property.type, parameters, isPrimaryKey)

                if (problem)
                    problems.push(`${apiName}: ${problem}`)
            }

            return problems
        }



        // A create must give the new object its primary key; a modify can't change it.
        function validatePrimaryKey(effect: ActionTypeD.Effect, objectType: ObjectTypeD): string[] {

            const { primaryKey } = objectType

            if (effect.kind === "delete")
                return []

            const mapped = primaryKey in effect.mappings

            if (effect.kind === "modify" && mapped)
                return [`It can't change the primary key ${primaryKey}`]

            if (effect.kind !== "modify" && !mapped)
                return [`It must map the primary key ${primaryKey}: a new object needs one`]

            return []
        }



        // Why a mapping doesn't fit a property of this type, or null if it does.
        function getMappingProblem(
            mapping:      ActionTypeD.Mapping,
            type:         Property.Type,
            parameters:   ActionTypeD["parameters"],
            isPrimaryKey: boolean,
        ): string | null {

            switch (mapping.from) {

                case "parameter": {
                    const parameter = parameters[mapping.parameter]

                    if (!parameter)
                        return `the parameter ${mapping.parameter} isn't one of its parameters`

                    if (parameter.type !== type)
                        return `the parameter ${mapping.parameter} is a ${parameter.type}, not a ${type}`

                    return null
                }

                case "static":
                    return fits(mapping.value, type) ? null : `the static value isn't a ${type}`

                case "current-user":
                    return type === "string" ? null : "the current user goes only in a string property"

                case "current-time":
                    return type === "timestamp" ? null : "the current time goes only in a timestamp property"

                case "generated":
                    return isPrimaryKey && type === "string" ? null : "a generated ID goes only in a string primary key"
            }
        }

    }



    // ─── Action ─────────────────────────────────────────────────────────────
    // A run's values, checked against its action type's parameters before its edits are made (Kinetics). Links
    // aren't checked: a key may name an object that doesn't exist, as a backing dataset's may.
    export namespace Action {

        type Parameters = Kinetic.ExecuteAction.Request["parameters"]

        // Why the values can't run it, one sentence each; none if they can.
        export function validate(actionType: ActionTypeD, parameters: Parameters): string[] {

            const unknown = Object.keys(parameters)
                .filter((apiName) => !(apiName in actionType.parameters))
                .map((apiName) => `${apiName} isn't one of its parameters`)

            const invalid = Foundations.getEntries(actionType.parameters)
                .map(([apiName, parameter]) => getParameterProblem(apiName, parameter, parameters[apiName]))
                .filter((problem) => problem !== null)

            return [...unknown, ...invalid]
        }



        // Why one value doesn't fit its parameter, or null if it does.
        function getParameterProblem(apiName: string, parameter: ActionTypeD.Parameter, value: Property.Value | undefined): string | null {

            if (value === undefined || value === null)
                return parameter.required ? `${apiName} is required` : null

            if (parameter.type === "objectRef")
                return typeof value === "string" && value !== "" ? null : `${apiName} must be the primary key of the object picked`

            return fits(value, parameter.type) ? null : `${apiName} must be a ${parameter.type}`
        }
    }



    // A value as its property stores it: dates, timestamps and decimals as strings. Null fits any.
    function fits(value: Property.Value, type: Property.Type): boolean {

        if (value === null)
            return true

        switch (type) {
            case "string":
            case "date":
            case "timestamp":
            case "decimal":
                return typeof value === "string"
            case "integer":
            case "long":
                return Number.isInteger(value)
            case "double":
                return typeof value === "number"
            case "boolean":
                return typeof value === "boolean"
        }
    }
}
