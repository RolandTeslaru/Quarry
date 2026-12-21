import { describe, expect, it } from "vitest"
import { ActionType } from "../ActionType"
import { ObjectType } from "../ObjectType"
import { Property } from "../Property"

describe("Action parameter foreign keys", () => {

    const aircraft = ObjectType.createRid()
    const company  = ObjectType.createRid()
    const property = Property.ApiName.parse("operatorId")

    const definition = ActionType.Definition.parse({
        apiName: "createAircraft",
        ui: {
            icon:  "tag",
            color: "sky",
        },
        parameters: {
            operator: {
                displayName: "Operator",
                type:        "string",
                required:    true,
                description: null,
            },
        },
        effects: [{
            kind:          "create",
            objectTypeRid: aircraft,
            mappings: {
                aircraftId: { from: "generated" },
                operatorId: {
                    from:      "parameter",
                    parameter: "operator",
                },
            },
        }],
    })

    const key = {
        holderRid: aircraft,
        property,
        targetRid: company,
    }

    it("resolves repeated links to one target through the property mapping", () => {
        const parameters = ActionType.getParametersWithForeignKeys(definition, [key, key])

        expect(parameters).toMatchObject({
            operator: {
                type:       "string",
                foreignKey: { objectTypeRid: company },
            },
        })
    })

    it("keeps a primitive input when two links disagree about its target", () => {
        const parameters = ActionType.getParametersWithForeignKeys(definition, [
            key,
            {
                ...key,
                targetRid: ObjectType.createRid(),
            },
        ])

        expect(parameters).toEqual(definition.parameters)
    })
})
