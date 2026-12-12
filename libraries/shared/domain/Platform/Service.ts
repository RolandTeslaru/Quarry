import { z } from "zod"

export namespace Service {

    export const Name = z.enum([
        "identity",
        "gatekeeper",
        "library",
        "catalog",
        "forge",
        "keychain",
        "code-workspace",
        "data-connection",
        "ontology",
    ])
    export type Name = z.infer<typeof Name>
}
