import { z } from "zod"
import { Project } from "../Library/Project"
import type { ObjectType } from "./ObjectType"
import type { Ontology } from "./Ontology"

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



    // Where Holocron's resources sit in the Library, under its project: a folder per ontology, then per object type.
    // Paths are by name, so they create the resources; Holocron finds them again by the RIDs it stores.
    //
    //   /Holocron/<ontology rid>/Pipelines         its pipelines workspace: a folder per object type, a file per version
    //   /Holocron/<ontology rid>/Object types/<object type rid>/
    //       edits        every edit drained from the queue, read by each of the pipeline's versions
    //       v3/merged    the live pipeline's
    //       v4/merged    a replacement's, building after a schema change
    export namespace FS {

        // The ontology's folder: its object types' folders, and its pipelines workspace.
        export const getOntologyFolder = (ontologyRid: Ontology.Rid): string =>
            `/Holocron/${ontologyRid}`

        export const getObjectTypeFolder = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): string =>
            `${getOntologyFolder(ontologyRid)}/Object types/${objectTypeRid}`

        export namespace EditDataset {
            export const getPath = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): string =>
                `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/edits`
        }

        export namespace MergedDataset {
            export const getPath = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid, version: number): string =>
                `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/v${version}/merged`
        }
    }
}
