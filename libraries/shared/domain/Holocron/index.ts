import { Grant } from "../Gatekeeper/Grant"
import { InternalUser } from "../Identity/InternalUser"
import { Project } from "../Library/Project"
import * as CacheMod         from "./Cache"
import * as PipelineMod      from "./Pipeline"
import * as GenerationMod    from "./Generation"
import * as GenerationJobMod from "./GenerationJob"
import * as SweepMod         from "./sweep"
import * as FSMod            from "./FS"
import * as EventListenerMod from "./EventListener"
import * as EventMod         from "./Event"
import * as ApiMod           from "./api"

/** Holocron: the ontology's object storage, and what it owns in the Library. */
export namespace Holocron {

    // Its project, seeded by ontology/001_initial.sql, for the datasets its index pipelines write. Only its account
    // (Identity.InternalUser.Holocron) is granted on it, so no member sees it.
    export const PROJECT_RID = Project.Rid.parse("ri.library.main.project.00000000-0000-7000-8000-000000000001")

    // Its account, as the principal a server acts as when the work needs a member rather than the service: its
    // pipelines workspaces are created and committed to as it, and their checks and builds run as it. A
    // Principal.User. GrantSubject is the same account as a grant's subject: what its pipelines are granted on.
    export const ACCOUNT = {
        type:          "user",
        userRid:       InternalUser.Holocron.RID,
        workspaceRole: "member",
        via:           "holocron",

        GrantSubject:  { type: "user", userRid: InternalUser.Holocron.RID } satisfies Grant.Subject,
    } as const

    // Its repository template, from the repository's root: the shared files, and one per pipeline version.
    export const CODE_WORKSPACE_TEMPLATE_DIRECTORY = "repository-templates/holocron-pipelines"

    export import Cache         = CacheMod.Cache
    export import Pipeline      = PipelineMod.Pipeline
    export import Generation    = GenerationMod.Generation
    export import GenerationJob = GenerationJobMod.GenerationJob
    export import Sweep         = SweepMod.Sweep
    export import FS            = FSMod.FS
    export import EventListener = EventListenerMod.EventListener
    export import Event         = EventMod.Event
    export import API           = ApiMod.API
}
