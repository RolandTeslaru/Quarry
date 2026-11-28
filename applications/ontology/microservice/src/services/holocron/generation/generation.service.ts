import { Injectable } from '@nestjs/common';
import { type Forge, type Foundations, Holocron } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { type GenerationKey, GenerationRepository } from './generation.repository';

import Generation = Holocron.Generation;

// Holocron's own records, written as the service: whoever asked was checked first.
const GENERATIONS = Principal.SELF('holocron.generations');


// Each indexed type's generations (Holocron.Generation, docs/design/holocron.md §5): which one is live, which one is
// open and whose lease that is, and what each was built from. The index kinds hold the generations' data; this says
// which of it reads see.
//
//   withLock     the types' family locks, in RID order, held while `work` runs: an open, a commit, an abort and an
//                action's apply take them first, so they run one after the other per type. `work` may change an
//                index server in its own transactions: the records it changes here land when the lock's does.
//   getOpen      the type's open generation, if any.
//   getLive      each type's live generation, if any.
//   open         a new open generation: the type's next number, never reused, with its job and lease.
//   abort        the open generation ended: its lease no longer answers.
//   goLive       the open generation live, built from its source; the live one before it retired.
@Injectable()
export class GenerationService {

    constructor(
        private readonly repository: GenerationRepository,
    ) {}



    public async withLock<T>(keys: GenerationKey[], work: () => Promise<T>): Promise<T> {
        return this.repository.withLock(GENERATIONS, keys, work);
    }



    public async getOpen(key: GenerationKey): Promise<Generation | null> {
        return this.repository.getOpen(GENERATIONS, key);
    }



    public async getLive(resourceRids: GenerationKey['resourceRid'][], branch: Foundations.Branch): Promise<Generation[]> {
        return this.repository.getLiveMany(GENERATIONS, resourceRids, branch);
    }



    public async open(key: GenerationKey, jobRid: Forge.Job.Rid, lease: Generation.Lease): Promise<Generation> {
        return this.repository.open(GENERATIONS, key, jobRid, lease);
    }



    public async abort(key: GenerationKey, generation: number): Promise<void> {
        await this.repository.abort(GENERATIONS, key, generation);
    }



    public async goLive(key: GenerationKey, generation: number, source: Generation.Source): Promise<void> {
        await this.repository.goLive(GENERATIONS, key, generation, source);
    }
}
