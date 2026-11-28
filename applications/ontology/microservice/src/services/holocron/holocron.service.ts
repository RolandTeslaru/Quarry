import { Injectable } from '@nestjs/common';
import { Holocron, Ontology } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { EditQueueRepository } from './edit-queue/edit-queue.repository';
import { ObjectTypeMethods } from './methods/holocron-object-type.methods.service';
import { ObjectDatabaseService } from './object-database/object-database.service';

import ObjectType = Ontology.ObjectType;

// Holocron works as the service: whoever asked was checked first, by its own routes or by Kinetics.
export const HOLOCRON = Principal.SELF('holocron');

const log = System.log.withContext('Holocron');


// Holocron: the ontology's object storage. Its object database (ObjectDatabaseService) holds the indexes, and each
// object type's pipeline (PipelineService) builds them. Per object type (objectType, ObjectTypeMethods):
//
//   initialize            Holocron's account granted what its pipeline reads and writes, then its pipeline made.
//   replace               the same grants, for a backing dataset it may have switched to, then its pipeline's
//                         replacement, if the save changed what the pipeline reads.
//   startIndexation       its queued edits into its edits dataset, then its pipeline's build started. Also when its
//                         latest merge recipe is published (listeners/recipe-changed.processor.ts).
//   openGeneration      for a generation job's runtime: the next generation's empty table, a login to load it, and its
//                         lease. One left open by a job given up on is replaced.
//   commitGeneration    the lease's generation goes live, with the edits made while it was built: its pipeline indexed.
//   abortGeneration     the lease's generation dropped, and its login.
//   getLiveGenerations  each one's live generation, and the job that built it.
//
// And for the actions Kinetics runs:
//
//   appendEdits           one action's edits, all or none, each object type's in its own order, then applied to the
//                         object database at once.
//
// And on its own, every 6 hours:
//
//   sweepEditQueues       each object type with edits still queued indexed again, so they reach its merged dataset.
@Injectable()
export class HolocronService {

    constructor(
        public readonly objectType:      ObjectTypeMethods,
        private readonly editQueue:      EditQueueRepository,
        private readonly objectDatabase: ObjectDatabaseService,
    ) {}



    // Whoever ran the action was checked by Kinetics: the queue is the service's to write. Stored first, then applied
    // to the object database at once, so a read after the action sees them. The queue keeps them for the next
    // indexation either way. The object types are those the edits are of.
    public async appendEdits(
        objectTypes: Record<ObjectType.Rid, ObjectType>,
        drafts:      Ontology.Edit.Draft[],
    ): Promise<Ontology.Edit[]> {

        const edits = await this.editQueue.append(HOLOCRON, drafts);

        await this.objectDatabase.applyEdits(objectTypes, edits);

        return edits;
    }



    // Each type its own indexation, as Holocron's account: one that can't start now (being built, trashed) is logged and
    // tried again next time, and the others go on.
    @Sweep(Holocron.Sweep.EditQueues.Definition)
    public async sweepEditQueues(): Promise<Holocron.Sweep.EditQueues.Result> {

        const objectTypeRids = await this.editQueue.listQueuedObjectTypes(HOLOCRON);

        let started = 0;
        let failed  = 0;

        for (const objectTypeRid of objectTypeRids) {
            try {
                await this.objectType.startIndexation(Holocron.ACCOUNT, objectTypeRid);

                started += 1;
            }
            catch (error) {
                const reason = error instanceof Error ? error.message : String(error);

                failed += 1;

                log.warning(`Couldn't index ${objectTypeRid} for its queued edits`, { error: reason });
            }
        }

        return { started, failed };
    }
}
