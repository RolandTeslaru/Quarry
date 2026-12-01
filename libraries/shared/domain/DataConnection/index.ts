import { Grant } from "../Gatekeeper/Grant"
import { InternalUser } from "../Identity/InternalUser"
import * as SourceMod  from "./Source"
import * as SyncMod    from "./Sync"
import * as FSMod      from "./FS"
import * as ProbeMod   from "./Probe"
import * as ApiMod     from "./api"

/** External systems and the syncs that copy them into datasets. */
export namespace DataConnection {

    // Its account, as the principal the server acts as when the work needs a member rather than the service: the
    // sources' workspaces are created and committed to as it, and it reads their credentials for their jobs. It never
    // runs a build: syncs run as the people who start them. GrantSubject is the same account as a grant's subject:
    // owner of each project's hidden folder (FS), editor on each source and its syncs' datasets, viewer on its credential.
    export const ACCOUNT = {
        type:          "user",
        userRid:       InternalUser.DataConnection.RID,
        workspaceRole: "member",
        via:           "data-connection",

        GrantSubject:  { type: "user", userRid: InternalUser.DataConnection.RID } satisfies Grant.Subject,
    } as const

    // Each source type's repository template, from the repository's root: repository-templates/data-connectors/<definition id>.
    export const getCodeWorkspaceTemplateDirectory = (definitionId: Source.DefinitionId): string =>
        `repository-templates/data-connectors/${definitionId}`

    export import Source  = SourceMod.Source
    export import Sync    = SyncMod.Sync
    export import FS      = FSMod.FS
    export import Probe   = ProbeMod.Probe

    export import API   = ApiMod.API
}
