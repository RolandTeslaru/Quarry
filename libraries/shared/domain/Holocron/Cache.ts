import type { Dataset } from "../Dataset/Dataset"


// Holocron's keys in the server's cache (CacheService), each with who invalidates it.
export namespace Cache {

    // The object types a dataset backs, as Holocron's account sees them; most datasets back none. Invalidated when an
    // object type is created or saved (ObjectTypeIndexService.initialize and replace), for its backing dataset before and
    // after.
    export namespace BackedObjectTypes {
        export const getKey = (datasetRid: Dataset.Rid): string => `holocron:backed-object-types:${datasetRid}`
    }
}
