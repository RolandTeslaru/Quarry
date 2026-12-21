import { z } from "zod"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { Ontology } from "../Ontology"
import type { LinkType } from "../LinkType"
import type { Property } from "../Property"
import { ObjectType } from "../ObjectType"
import * as ParameterMod from "./Parameter"
import * as MappingMod   from "./Mapping"
import * as EffectMod    from "./Effect"


// A way to change objects: a form people submit. Its parameters are the form; its effects say what
// a submission writes, in order, all of it in one transaction. An effect, by kind:
//
//   create            a new object. Its mappings must give the primary key.
//   modify            the object its object parameter picks. Only the properties it maps are written.
//   create-or-modify  the object picked, or a new one when none is.
//   delete            the object picked. No mappings.
//
// A mapping gives a property its value from a parameter, a static value, the current user, the current time, or a
// generated ID. Each effect writes its own object type. A library resource, like its object types: who may submit it
// is Gatekeeper's, on the action type.
export namespace ActionType {

    export type  Rid = Foundations.Rid<"ontology", "action-type">
    export const Rid = Foundations.Rid.generateSchema("ontology", "action-type")
    export const createRid = () => Foundations.Rid.create("ontology", "action-type")

    // camelCase, a verb first, unique within the ontology: `closeTicket`.
    export const ApiName = Foundations.ApiName.generateSchema("ActionType", "An action type", "camelCase")
    export type  ApiName = z.infer<typeof ApiName>

    export const Kind = z.enum(["create", "modify", "create-or-modify", "delete"])
    export type  Kind = z.infer<typeof Kind>



    export import Parameter = ParameterMod.Parameter
    export import Mapping   = MappingMod.Mapping
    export import Effect    = EffectMod.Effect



    // ─── Action type ────────────────────────────────────────────────────────
    export const Schema = Resource.Base.extend({
        rid:           Rid,
        type:          z.literal("action-type"),
        parentRid:     Resource.Rid,
        ontologyRid:   Ontology.Rid,
        apiName:       ApiName,
        ui:            ObjectType.Ui,
        parameters:    z.record(Parameter.ApiName, Parameter.Schema),     // in form order
        effects:       Effect.Schema.array().min(1),                      // in order
    })

    // What creating sets and replacing changes. Its name, description and place are the Library's.
    export const Definition = Schema.pick({
        apiName:       true,
        ui:            true,
        parameters:    true,
        effects:       true,
    })
    export type  Definition = z.infer<typeof Definition>



    // The object types its effects write, each once, in the order they first appear.
    export function getObjectTypeRids(definition: Pick<Definition, "effects">): ObjectType.Rid[] {

        const rids = new Set<ObjectType.Rid>()

        for (const effect of definition.effects)
            rids.add(effect.objectTypeRid)

        return [...rids]
    }



    // Undefined until the first mapping, null once any mapping disagrees or has no target.
    function getCommonTarget(
        previous: ObjectType.Rid | null | undefined,
        target:   ObjectType.Rid | null,
    ): ObjectType.Rid | null {
        return previous === undefined || previous === target ? target : null
    }



    export function getParametersWithForeignKeys(
        definition: Definition,
        keys:       Iterable<LinkType.ForeignKey>,
    ): ActionType["parameters"] {

        const byProperty: Record<ObjectType.Rid, Record<Property.ApiName, ObjectType.Rid | null>> = {}

        for (const { holderRid, property, targetRid } of keys) {
            byProperty[holderRid] ??= Object.create(null)
            byProperty[holderRid][property] = getCommonTarget(byProperty[holderRid][property], targetRid)
        }

        const byParameter: Record<Parameter.ApiName, ObjectType.Rid | null> = Object.create(null)

        for (const effect of definition.effects) {
            if (effect.kind === "delete")
                continue

            for (const [property, mapping] of Object.entries(effect.mappings)) {
                if (mapping.from !== "parameter")
                    continue

                const target = byProperty[effect.objectTypeRid]?.[property] ?? null

                byParameter[mapping.parameter] = getCommonTarget(byParameter[mapping.parameter], target)
            }
        }

        const parameters: ActionType["parameters"] = {}

        for (const [name, parameter] of Object.entries(definition.parameters)) {
            if (parameter.type === "objectRef") {
                parameters[name] = parameter
                continue
            }

            // Recompute on replace even when the caller sends back the previous snapshot.
            const { foreignKey, ...primitive } = parameter
            const objectTypeRid = byParameter[name]

            if (objectTypeRid) {
                parameters[name] = {
                    ...primitive,
                    foreignKey: { objectTypeRid },
                }
            } else {
                parameters[name] = primitive
            }
        }

        return parameters
    }
}
export type ActionType = z.infer<typeof ActionType.Schema>
