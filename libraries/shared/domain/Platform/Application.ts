import { z } from "zod"

// The workspace's applications. An app is part of the platform, not a Library
// resource: it lives in code (a frontend app or the MCP endpoint), nobody
// creates or trashes one. The id is what the server knows it by — what an
// access event says a resource was opened in.
export namespace Application {

    export const Id = z.enum([
        "library",
        "mcp",
        "datasets",
        "mediasets",
        "data-connection",
        "keychain",
        "code-workspaces",
        "forge",
        "lineage-explorer",
        "ontology-studio",
        "object-explorer",
        "constellation",
        "dossier",
        "directory",
        "architecture",
        "layout-demo",                                   // test apps: the shell's layouts
        "minimal-demo",
        "ui-playground",
    ])
    export type  Id = z.infer<typeof Id>
}
