import { z } from "zod"

/** The name a thing is known by in the API: `OffshoreEntity`, `closeTicket`. Each kind generates its own schema. */
export namespace ApiName {

    /** How an API name is written: object types in PascalCase, everything else in camelCase. */
    export type Casing = "PascalCase" | "camelCase"

    const CASINGS: Record<Casing, { pattern: RegExp; rule: string }> = {
        PascalCase: { pattern: /^[A-Z][A-Za-z0-9]*$/, rule: "PascalCase: a capital letter, then letters and digits" },
        camelCase:  { pattern: /^[a-z][A-Za-z0-9]*$/, rule: "camelCase: a lowercase letter, then letters and digits" },
    }

    /**
     * A kind's API name schema, branded `<kind>.ApiName` so one kind's can't stand in for another's: at most 100
     * characters, in its casing, and none of its reserved names. `label` starts its messages: "An object type".
     */
    export function generateSchema<K extends string>(kind: K, label: string, casing: Casing, reserved: readonly string[] = []) {
        const { pattern, rule } = CASINGS[casing]

        return z.string()
            .max(100)
            .regex(pattern, `${label}'s API name is ${rule}`)
            .refine((name) => !reserved.includes(name), "This API name is reserved")
            .brand<`${K}.ApiName`>()
    }
}
