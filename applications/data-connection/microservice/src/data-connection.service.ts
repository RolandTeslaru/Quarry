import { ForbiddenException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { DataConnection, Images } from '@quarry/shared/domain';
import { Encryption } from '@quarry/shared/server/encryption';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ProbeService } from './services/probe/probe.service';
import { SourceService } from './services/source/source.service';
import { SyncService } from './services/sync/sync.service';


@Injectable()
export class DataConnectionService {

    constructor(
        public readonly sources: SourceService,
        public readonly syncs:   SyncService,
        public readonly probes:  ProbeService,
    ) {}



    // The job has access to the source. Only Data Connection's account needs access to its credential.
    @Transactional()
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
                ? {
                    rid:    encrypted.rid,
                    values: Encryption.decrypt(encrypted.blob),
                }
                : null,
        };
    }
}
