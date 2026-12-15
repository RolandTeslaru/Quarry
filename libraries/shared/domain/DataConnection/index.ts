import { Grant } from "../Gatekeeper/Grant"
import { InternalUser } from "../Identity/InternalUser"
import * as SourceMod  from "./Source"
import * as SyncMod    from "./Sync"
import * as ProbeMod   from "./Probe"
import * as ApiMod     from "./api"
import * as McpMod     from "./mcp"

/** External systems and the syncs that copy them into datasets. */
export namespace DataConnection {

    // Its account, as the principal the server acts as when the work needs a member rather than the service: it reads
    // sources' credentials for their probes and jobs. It never runs a build: syncs run as the people who start them.
    // GrantSubject is the same account as a grant's subject: editor on each source, viewer on its credential.
    export const ACCOUNT = {
        type:          "user",
        userRid:       InternalUser.DataConnection.RID,
        workspaceRole: "member",
        via:           "data-connection",

        GrantSubject:  { type: "user", userRid: InternalUser.DataConnection.RID } satisfies Grant.Subject,
    } as const

    // Each source type's connector template, from the repository's root: repository-templates/data-connectors/<definition id>.
    export const getTemplateDirectory = (definitionId: Source.DefinitionId): string =>
        `repository-templates/data-connectors/${definitionId}`

    export import Source  = SourceMod.Source
    export import Sync    = SyncMod.Sync
    export import Probe   = ProbeMod.Probe

    export import API   = ApiMod.API
    export import MCP   = McpMod.MCP
}
