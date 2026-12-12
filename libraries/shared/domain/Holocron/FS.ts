import { ObjectType } from "../Ontology/ObjectType"
import type { Ontology } from "../Ontology/Ontology"
import type { Resource } from "../Library/Resource"
import { Pipeline } from "./Pipeline"

// Each object type's pipeline code workspace, in its folder: a commit to it republishes only its recipes, and a failing
// check holds up only its pipeline.
const CODE_WORKSPACE_NAME = "Pipeline"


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
    export const getOntologyFolder = (ontologyRid: Ontology.Rid): Resource.Path =>
        `/Holocron/${ontologyRid}`

    export const getObjectTypeFolder = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): Resource.Path =>
        `${getOntologyFolder(ontologyRid)}/Object types/${objectTypeRid}`

    // The object type's pipeline code workspace.
    export const getCodeWorkspacePath = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): Resource.Path =>
        `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/${CODE_WORKSPACE_NAME}`

    export namespace EditDataset {
        export const getPath = (ontologyRid: Ontology.Rid, objectTypeRid: ObjectType.Rid): Resource.Path =>
            `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/edits`
    }

    // A pipeline version's folder under its object type's: v1, v2, …
    export const getVersionFolderName = (version: Pipeline.Version): string => `v${version}`

    export namespace MergedDataset {
        export const getPath = (
            ontologyRid:   Ontology.Rid,
            objectTypeRid: ObjectType.Rid,
            version:       Pipeline.Version,
        ): Resource.Path =>
            `${getObjectTypeFolder(ontologyRid, objectTypeRid)}/${getVersionFolderName(version)}/merged`
    }
}
