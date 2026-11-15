import { ForbiddenException, Injectable } from '@nestjs/common';
import { type Dataset, type Forge, Foundations, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { ObjectTypeService } from '../object-type/object-type.service';
import { type IndexedResource, type JobConnection, TabularIndexRepository } from './tabular/tabular-index.repository';

import ObjectType = Ontology.ObjectType;
import Property = Ontology.Property;

// Holocron works on its index server as the service: whoever asked was checked first, by its own routes.
export const HOLOCRON = Principal.SELF('holocron');

// Builds run on main until object types have other branches.
const BRANCH = Foundations.MAIN_BRANCH;


// Holocron: the ontology's object storage, one index kind each: tabular now, graph later. An index job's runtime
// builds its object type's next version, with the job's token (write on the object type, from its scope):
//
//   openIndexVersion    the next version's empty table, and a login that may only INSERT into it.
//   commitIndexVersion  the version goes live, built by the token's job from the inputs it loaded.
//   abortIndexVersion   the open version dropped, and its login.
//
// Nothing is leased yet: a runtime that dies leaves its version open, and the type's next open fails until it's aborted.
@Injectable()
export class HolocronService {

    constructor(
        public  readonly gatekeeper:  GatekeeperService,
        public  readonly tabular:     TabularIndexRepository,
        private readonly objectTypes: ObjectTypeService,
    ) {}



    @SecurityGate('write')
    public async openIndexVersion(principal: Principal.User, objectTypeRid: ObjectType.Rid): Promise<JobConnection> {

        this.requireJob(principal);

        const objectType = (await this.objectTypes.repository.get(principal, objectTypeRid))!;
        const index      = this.getIndex(objectTypeRid);
        const columns    = this.getColumns(objectType);

        await this.tabular.openVersion(HOLOCRON, index, objectType.primaryKey, columns);

        return this.tabular.createLoaderRole(HOLOCRON, index);
    }



    @SecurityGate('write')
    public async commitIndexVersion(
        principal:     Principal.User,
        objectTypeRid: ObjectType.Rid,
        inputs:        Record<Dataset.Rid, Dataset.Sequence>,
    ): Promise<void> {

        const jobRid = this.requireJob(principal);
        const index  = this.getIndex(objectTypeRid);

        // No secondary indexes yet: the link keys' come with link types' indexing.
        await this.tabular.commitVersion(HOLOCRON, index, jobRid, inputs, []);
    }



    // Cleanup works on a type trashed meanwhile.
    @SecurityGate('write', { allowTrashed: true })
    public async abortIndexVersion(principal: Principal.User, objectTypeRid: ObjectType.Rid): Promise<void> {

        this.requireJob(principal);

        const index = this.getIndex(objectTypeRid);

        await this.tabular.abortVersion(HOLOCRON, index);
    }



    // Each object type's live version and the job that built it; null if it was never indexed on the branch.
    public async getLiveIndexVersions(
        objectTypeRids: ObjectType.Rid[],
        branch:         Foundations.Branch,
    ): Promise<Record<ObjectType.Rid, { version: number; jobRid: Forge.Job.Rid } | null>> {

        const live: Record<ObjectType.Rid, { version: number; jobRid: Forge.Job.Rid } | null> = {};

        for (const objectTypeRid of objectTypeRids) {
            const index   = { resourceRid: objectTypeRid, branch, prefix: 'ot' as const };
            const version = await this.tabular.getLiveVersion(HOLOCRON, index);

            live[objectTypeRid] = version ? { version: version.version, jobRid: version.jobRid } : null;
        }

        return live;
    }



    // A running job's token, never a person's session: its job, from the token's provenance.
    private requireJob(principal: Principal.User): Forge.Job.Rid {

        const { via, provenance } = principal;

        if (via !== 'forge-job' || provenance?.type !== 'forge-job')
            throw new ForbiddenException('Only a running job builds an index');

        return provenance.jobRid;
    }



    private getIndex(objectTypeRid: ObjectType.Rid): IndexedResource {
        return { resourceRid: objectTypeRid, branch: BRANCH, prefix: 'ot' };
    }



    // A column per property, of its type.
    private getColumns(objectType: ObjectType): Record<Property.ApiName, Property.Type> {

        const columns: Record<Property.ApiName, Property.Type> = {};

        for (const [apiName, property] of Object.entries(objectType.properties))
            columns[apiName as Property.ApiName] = property.type;

        return columns;
    }
}
