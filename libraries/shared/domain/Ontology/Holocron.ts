import { z } from "zod"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { Grant } from "../Gatekeeper/Grant"
import { InternalUser } from "../Identity/InternalUser"
import { Project } from "../Library/Project"
import { ObjectType } from "./ObjectType"
import type { Ontology } from "./Ontology"

// Holocron: the ontology's object storage, and what it owns in the Library.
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

    // Each object type's pipeline code workspace, in its folder (FS): a commit to it republishes only its recipes, and a
    // failing check holds up only its pipeline.
    export const CODE_WORKSPACE_NAME = "Pipeline"

    // Its repository template, from the repository's root: the shared files, and one per pipeline version.
    export const CODE_WORKSPACE_TEMPLATE_DIRECTORY = "applications/ontology/holocron-pipelines"



    // The predefined transforms of an object type's pipeline. Each is one Forge job, run by Holocron's runtime:
    //
    //   merge  the backing dataset and the objects' edits, into the merged dataset. Not built yet.
    //   index  its input dataset, loaded into the object type's next index version.
    export const Transform = z.enum(["merge", "index"])
    export type  Transform = z.infer<typeof Transform>



    // An object type's pipeline: one version per schema it's had, v1, v2, …, each a file in the workspace and a folder
    // of datasets (FS.MergedDataset). A new one replaces the live one once it's built. Kept in holocron.pipeline,
    // where its status is what the UI shows:
    //
    //   idle      never run
    //   indexing  a run's build is going
    //   indexed   its last run succeeded: the index serves liveVersion
    //   failed    its last run failed, with why
    export namespace Pipeline {

        export const Version = z.number().int().positive().brand("Holocron.Pipeline.Version")
        export type  Version = z.infer<typeof Version>

        export const FIRST_VERSION = Version.parse(1)

        export const getNextVersion = (version: Version): Version => Version.parse(version + 1)

        export const Status = z.enum(["idle", "indexing", "indexed", "failed"])
        export type  Status = z.infer<typeof Status>

        // Generated here: importing Forge's domain would import this one back (its recipes' Holocron runtime).
        const BuildRid = Foundations.Rid.generateSchema("forge", "build")

        export const Schema = z.object({
            objectTypeRid:    ObjectType.Rid,
            latestVersion:    Version,                      // the newest committed: the live one, or a replacement building
            mergedDatasetRid: Dataset.Rid,                  // the latest version's merged dataset: how its recipe's publish is known
            liveVersion:      Version.nullable(),           // the one the index serves: null until a run first succeeds
            status:           Status,
            buildRid:         BuildRid.nullable(),          // the latest run's build
            indexedAt:        z.coerce.date().nullable(),   // when a run last succeeded
            error:            z.string().nullable(),        // the last failed run's message
        })
    }
    export type Pipeline = z.infer<typeof Pipeline.Schema>



    // Where Holocron's resources sit in the Library, under its project: a folder per ontology, then per object type.
    // Paths are by name, so they create the resources; Holocron finds them again by the RIDs it stores.
    //
    //   /Holocron/<ontology rid>/Object types/<object type rid>/
    //       Pipeline     its code workspace: a file per pipeline version
    //       edits        every edit drained from the queue, read by each of the pipeline's versions
    //       v3/merged    the live pipeline's
    //       v4/merged    a replacement's, building after a schema change
    export namespace FS {

        // The ontology's folder: its object types' folders.
        export const getOntologyFolder = (ontologyRid: Ontology.Rid): string =>
            `/Holocron/${ontologyRid}`

        export const getObjectTypeFolder = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): string =>
            `${getOntologyFolder(ontologyRid)}/Object types/${objectTypeRid}`

        // The object type's pipeline code workspace.
        export const getCodeWorkspacePath = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): string =>
            `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/${CODE_WORKSPACE_NAME}`

        export namespace EditDataset {
            export const getPath = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): string =>
                `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/edits`
        }

        // A pipeline version's folder under its object type's: v1, v2, …
        export const getVersionFolderName = (version: Pipeline.Version): string => `v${version}`

        export namespace MergedDataset {
            export const getPath = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid, version: Pipeline.Version): string =>
                `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/${getVersionFolderName(version)}/merged`
        }
    }
}
