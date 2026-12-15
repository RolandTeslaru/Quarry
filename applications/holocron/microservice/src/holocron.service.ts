import { Injectable } from '@nestjs/common';
import { Holocron } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ObjectTypeIndexService } from './services/object-type-index/object-type-index.service';

const HOLOCRON = Principal.SELF('holocron');

const log = System.log.withContext('Holocron');


@Injectable()
export class HolocronService {

    public constructor(
        public readonly objectType: ObjectTypeIndexService,
        private readonly storage:   OntologyStorageService,
    ) {}



    // One busy object type must not hold up the others.
    @Sweep(Holocron.Sweep.EditQueues.Definition)
    public async sweepEditQueues(): Promise<Holocron.Sweep.EditQueues.Result> {

        const objectTypeRids = await this.storage.editQueue.listQueuedObjectTypes(HOLOCRON);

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

        return {
            started,
            failed,
        };
    }
}
