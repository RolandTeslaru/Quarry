import { z } from "zod"
import { uuidv7 } from "./uuidv7"

// Names one thing: ri.<service>.main.<type>.<locator>. `main` never changes: Quarry runs one copy of each service.
//
// A template literal type, not a brand: a dataset's RID is also a resource's RID without a cast, while a plain
// string is neither until it's parsed.
export type Rid<S extends string = string, T extends string = string> = `ri.${S}.main.${T}.${string}`

export namespace Rid {

    // Which one it is. Any text: each kind of RID checks its own.
    export const Locator = z.string().brand("Foundations.Rid.Locator")
    export type  Locator = z.infer<typeof Locator>

    const SEGMENT = /[a-z][a-z0-9-]*/
    const UUID    = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/



    const getPattern = (service: string, type: string, locator: RegExp) =>
        new RegExp(`^ri\\.${service}\\.main\\.${type}\\.${locator.source}$`)



    // Any service and type whose locator is a UUID, so not an object's RID.
    export const Any = z.string()
        .regex(getPattern(SEGMENT.source, SEGMENT.source, UUID), "Not a RID")
        .transform(rid => rid as Rid)



    // One kind of RID. Its locator is a UUID unless it says otherwise.
    export const generateSchema = <S extends string, T extends string>(service: S, type: T, locator = UUID) =>
        z.string()
            .regex(getPattern(service, type, locator), `Not a ${service} ${type} RID`)
            .transform(rid => rid as Rid<S, T>)



    // Any service, one of these types.
    export const ofTypes = <T extends string>(types: readonly T[]) =>
        z.string()
            .regex(getPattern(SEGMENT.source, `(?:${types.join("|")})`, UUID), `Not a RID of type ${types.join(" | ")}`)
            .transform(rid => rid as Rid<string, T>)



    export const create = <S extends string, T extends string>(
        service: S,
        type:    T,
        locator: Locator = uuidv7() as Locator,
    ): Rid<S, T> =>
        `ri.${service}.main.${type}.${locator}`



    // The only place a RID is taken apart.
    export function unpack<S extends string, T extends string>(rid: Rid<S, T>) {

        // A locator can have dots of its own.
        const [, service, , type, ...locator] = rid.split(".")

        return {
            service: service as S,
            type:    type as T,
            locator: locator.join(".") as Locator,
        }
    }
}
