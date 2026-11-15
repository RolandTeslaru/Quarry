import { Project } from "../Library/Project"

// Holocron: the ontology's object storage, and what it owns in the Library.
export namespace Holocron {

    // Its project, seeded by ontology/001_initial.sql, for the datasets its index pipelines write. Only its account
    // (Identity.InternalUser.Holocron) is granted on it, so no member sees it.
    export const PROJECT_RID = Project.Rid.parse("ri.library.main.project.00000000-0000-7000-8000-000000000001")
}
