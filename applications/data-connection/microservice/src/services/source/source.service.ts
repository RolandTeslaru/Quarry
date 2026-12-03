import { ForbiddenException, BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { DataConnection, type Gatekeeper, Keychain, Library, type Platform } from '@quarry/shared/domain';
import type { SourceDefinition } from '@quarry/integrations/core/definition';
import { findDefinition, SOURCE_DEFINITIONS_WIRE } from '@quarry/integrations/definitions';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { KeychainService } from '@quarry/platform-kernel/services/Keychain/keychain.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { SourceRepository } from './source.repository';

import ACCOUNT = DataConnection.ACCOUNT;

const DATA_CONNECTION = Principal.SELF('data-connection');

/**
 * Sources: create, get, open, list. A running sync job gets a source's credential decrypted, read from Keychain as
 * Data Connection's account, from DataConnectionService.
 */
@Injectable()
export class SourceService {

    constructor(
        private readonly gatekeeper:   GatekeeperService,
        private readonly keychain:     KeychainService,
        private readonly library:      LibraryService,
        private readonly repository:   SourceRepository,
    ) {}

    /** Every source type, with its config forms as JSON Schema. */
    definitions(): Record<DataConnection.Source.DefinitionId, DataConnection.Source.Definition> {
        return SOURCE_DEFINITIONS_WIRE;
    }

    /**
     * The config is validated against its definition's zod Config here — the
     * shared request only knows it's a record. The credential must be of the
     * definition's template and usable by the creator (read, checked by
     * Keychain). Write on the parent is asserted (RLS checks it too, on the row): before Data Connection's account
     * is granted anything on it.
     */
    async create(principal: Principal, request: DataConnection.API.Source.Create.Request): Promise<DataConnection.Source> {
        const definition = findDefinition(request.definitionId);

        if (!definition)
            throw new BadRequestException(`Unknown source type '${request.definitionId}'`);

        const config = definition.Config.safeParse(request.config);

        if (!config.success)
            throw new BadRequestException(`Invalid ${definition.displayName} config: ${z.prettifyError(config.error)}`);

        await this.assertConfig(principal, definition, request);
        await this.gatekeeper.assert(principal, 'write', request.parentRid);

        const source = await this.repository.create(principal, {
            rid:           DataConnection.Source.createRid(),
            name:          request.name,
            description:   request.description,
            parentRid:     request.parentRid,
            definitionId:  definition.id,
            config:        config.data,
            credentialRid: request.credentialRid,
            outputFolderRid: request.outputFolderRid,
        });

        // Data Connection's account reads its credential for its probes and jobs. The service grants it: the source's
        // creator may not manage its credential.
        const grants: Pick<Gatekeeper.Grant, 'resourceRid' | 'subject' | 'role'>[] = [
            { resourceRid: source.rid, subject: ACCOUNT.GrantSubject, role: 'editor' },
        ];

        if (source.credentialRid)
            grants.push({ resourceRid: source.credentialRid, subject: ACCOUNT.GrantSubject, role: 'viewer' });

        await this.gatekeeper.grantMany(DATA_CONNECTION, grants);

        return source;
    }

    async get(principal: Principal, rid: DataConnection.Source.Rid): Promise<DataConnection.Source> {
        return this.require(principal, rid);
    }

    /** An app opening the source's page — the open recorded with the read (audit). Only users open pages. */
    async open(principal: Principal, rid: DataConnection.Source.Rid, application: Platform.Application.Id): Promise<DataConnection.Source> {
        if (principal.type !== 'user')
            throw new ForbiddenException('Only users open pages');

        const source = await this.repository.open(principal, rid, application);

        if (!source)
            throw new NotFoundException('Not found');

        return source;
    }

    /** Sources the principal can discover (RLS). */
    async list(principal: Principal): Promise<DataConnection.Source[]> {
        return this.repository.list(principal);
    }

    /** The source's credential, encrypted — asserts the principal may use it (read). */
    async credentialOf(principal: Principal, source: DataConnection.Source): Promise<Keychain.Credential.Encrypted | null> {
        return source.credentialRid ? this.keychain.getEncryptedBlob(principal, source.credentialRid) : null;
    }

    /** The live source the principal can discover (RLS), or 404. */
    async require(principal: Principal, rid: DataConnection.Source.Rid): Promise<DataConnection.Source> {
        const source = await this.repository.get(principal, rid);

        if (!source)
            throw new NotFoundException('Not found');

        return source;
    }



    // The credential the definition asks for, of its template and readable by the creator (Keychain checks read), and
    // a default output folder that's a project or folder they can see (404 otherwise).
    private async assertConfig(
        principal:  Principal,
        definition: SourceDefinition,
        request:    DataConnection.API.Source.Create.Request,
    ): Promise<void> {

        const { credentialRid, outputFolderRid } = request;
        const credentialTemplate = definition.credential;

        if (credentialTemplate && !credentialRid)
            throw new BadRequestException(`A ${definition.displayName} source needs a ${credentialTemplate.displayName} credential`);

        if (!credentialTemplate && credentialRid)
            throw new BadRequestException(`A ${definition.displayName} source takes no credential`);

        if (credentialTemplate && credentialRid) {
            const credential = await this.keychain.getEncryptedBlob(principal, credentialRid);

            if (credential.templateId !== credentialTemplate.id)
                throw new BadRequestException(`A ${definition.displayName} source needs a ${credentialTemplate.displayName} credential, not '${credential.templateId}'`);
        }

        if (outputFolderRid) {
            const folder = await this.library.get(principal, outputFolderRid);

            if (!Library.Resource.CONTAINERS.includes(folder.type))
                throw new BadRequestException('A source\'s output folder must be a project or folder');
        }
    }
}
