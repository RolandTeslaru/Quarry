import { Grant } from "../Gatekeeper/Grant"
import { InternalUser } from "../Identity/InternalUser"
import { Project } from "../Library/Project"
import * as SourceMod  from "./Source"
import * as SyncMod    from "./Sync"
import * as FSMod      from "./FS"
import * as ApiMod     from "./api"

/** External systems and the syncs that copy them into datasets. */
export namespace DataConnection {

    // Its project, seeded by data_connection/001_initial.sql, for the sources' code workspaces. Only its account
    // (Identity.InternalUser.DataConnection) is granted on it, so no member sees them.
    export const PROJECT_RID = Project.Rid.parse("ri.library.main.project.00000000-0000-7000-8000-000000000002")

    // Its account, as the principal the server acts as when the work needs a member rather than the service: the
    // sources' workspaces are created and committed to as it, and it reads their credentials for their jobs. It never
    // runs a build: syncs run as the people who start them. GrantSubject is the same account as a grant's subject.
    export const ACCOUNT = {
        type:          "user",
        userRid:       InternalUser.DataConnection.RID,
        workspaceRole: "member",
        via:           "data-connection",

        GrantSubject:  { type: "user", userRid: InternalUser.DataConnection.RID } satisfies Grant.Subject,
    } as const

    // Each source type's repository template, from the repository's root: repository-templates/<definition id>.
    export const getCodeWorkspaceTemplateDirectory = (definitionId: Source.DefinitionId): string =>
        `repository-templates/${definitionId}`

    export import Source  = SourceMod.Source
    export import Sync    = SyncMod.Sync
    export import FS      = FSMod.FS

    export import API   = ApiMod.API
}
