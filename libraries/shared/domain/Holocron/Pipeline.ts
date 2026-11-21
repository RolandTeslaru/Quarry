import { z } from "zod"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { ObjectType } from "../Ontology/ObjectType"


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
