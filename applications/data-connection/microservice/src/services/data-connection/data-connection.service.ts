import { ForbiddenException, Injectable } from '@nestjs/common';
import type { DataConnection } from '@quarry/shared/domain';
import { decryptCredential } from '@quarry/integrations/core/decrypt-credential';
import { findDefinition } from '@quarry/integrations/definitions';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { SourceService } from '../source/source.service';

/** What crosses Data Connection's concepts: only that. A source's own work is SourceService's, a sync's SyncService's. */
@Injectable()
export class DataConnectionService {

    constructor(private readonly sources: SourceService) {}

    /**
     * What a running sync job connects to: its source, and the credential's values, decrypted. The one route that
     * hands out a secret, so only a job's own token gets it, not a person's session. Its scope decides which: the
     * source that published its recipe and that source's credential (Forge.Recipe.getJobScope), read as the job's
     * user — Keychain checks read on the credential too.
     */
    public async getJobConnection(principal: Principal.User, sourceRid: DataConnection.Source.Rid): Promise<DataConnection.API.Runtime.GetConnection.Response> {
        if (principal.via !== 'forge-job')
            throw new ForbiddenException('Only a running job gets a source\'s credential');

        const source = await this.sources.require(principal, sourceRid);
        const credential = await this.sources.credentialOf(principal, source);

        return { source, credential: decryptCredential(source, findDefinition(source.definitionId)!, credential) };
    }
}
