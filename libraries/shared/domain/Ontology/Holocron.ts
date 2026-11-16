import { z } from "zod"
import { Project } from "../Library/Project"

// Holocron: the ontology's object storage, and what it owns in the Library.
export namespace Holocron {

    // Its project, seeded by ontology/001_initial.sql, for the datasets its index pipelines write. Only its account
    // (Identity.InternalUser.Holocron) is granted on it, so no member sees it.
    export const PROJECT_RID = Project.Rid.parse("ri.library.main.project.00000000-0000-7000-8000-000000000001")



    // The predefined transforms of an object type's pipeline. Each is one Forge job, run by Holocron's runtime:
    //
    //   merge  the backing dataset and the objects' edits, into the merged dataset. Not built yet.
    //   index  its input dataset, loaded into the object type's next index version.
    export const Transform = z.enum(["merge", "index"])
    export type  Transform = z.infer<typeof Transform>
}
