import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataConnection } from '@quarry/shared/domain';
import { decryptCredential } from '@quarry/integrations/core/decrypt-credential';
import { findDefinition } from '@quarry/integrations/definitions';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ProbeService } from '../probe/probe.service';
import { SourceService } from '../source/source.service';
import { SyncService } from '../sync/sync.service';

import API = DataConnection.API;



// The Data Connection application's facade. Sources, syncs and probes are each one service's, so they're public:
// callers use `sources`, `syncs` and `probes` directly. What it adds is what no one of them owns:
//
//   getJobConnection   a running job's source and credential: the one route that hands out a secret
@Injectable()
export class DataConnectionService {

    constructor(
        public readonly sources: SourceService,
        public readonly syncs:   SyncService,
        public readonly probes:  ProbeService,
    ) {}



    // Only a job's own token gets a secret, never a person's session, and only for a source its recipe reads (its scope).
    // The credential is read as Data Connection's account: the source is the user's permission, never its credential.
    public async getJobConnection(principal: Principal.User, sourceRid: DataConnection.Source.Rid): Promise<API.Runtime.GetConnection.Response> {
        if (principal.via !== 'forge-job')
            throw new ForbiddenException('Only a running job gets a source\'s credential');

        const source     = await this.sources.require(principal, sourceRid);
        const credential = await this.sources.credentialOf(DataConnection.ACCOUNT, source);

        return { source, credential: decryptCredential(source, findDefinition(source.definitionId)!, credential) };
    }
}
