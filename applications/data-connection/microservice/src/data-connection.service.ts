import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataConnection, Images } from '@quarry/shared/domain';
import { Encryption } from '@quarry/shared/server/encryption';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ProbeService } from './services/probe/probe.service';
import { SourceService } from './services/source/source.service';
import { SyncService } from './services/sync/sync.service';




// The Data Connection application's facade. Sources, syncs and probes are each one service's, so they're public:
// callers use `sources`, `syncs` and `probes` directly. What it adds is what no one of them owns:
//
//   getJobConnection   a running job's source, its credential revealed: the one place a secret is handed out
@Injectable()
export class DataConnectionService {

    constructor(
        public readonly sources: SourceService,
        public readonly syncs:   SyncService,
        public readonly probes:  ProbeService,
    ) {}



    // Only a job's own token gets a secret, never a person's session, and only for a source its recipe reads (its scope).
    // The credential is read as Data Connection's account: the source is the user's permission, never its credential.
    public async getJobConnection(
        principal: Principal.User,
        sourceRid: DataConnection.Source.Rid,
    ): Promise<Images.PythonTransforms.Handoff.Request['sources'][string]> {

        if (principal.via !== 'forge-job')
            throw new ForbiddenException('Only a running job gets a source\'s credential');

        const source    = await this.sources.get(principal, sourceRid);
        const encrypted = await this.sources.getCredential(DataConnection.ACCOUNT, source);

        return {
            rid:        source.rid,
            config:     source.config,
            credential: encrypted
                ? { rid: encrypted.rid, values: Encryption.decrypt(encrypted.blob) }
                : null,
        };
    }
}
