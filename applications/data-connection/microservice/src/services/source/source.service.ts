import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { DataConnection, type Gatekeeper, Keychain, Library, type Platform } from '@quarry/shared/domain';
import type { SourceDefinition } from '@quarry/integrations/core/definition';
import { findDefinition, SOURCE_DEFINITIONS_WIRE } from '@quarry/integrations/definitions';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { KeychainService } from '@quarry/platform-kernel/services/Keychain/keychain.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { PublisherService } from '../publisher/publisher.service';
import { SourceRepository } from './source.repository';

import API        = DataConnection.API.Source;
import ACCOUNT    = DataConnection.ACCOUNT;
import Source     = DataConnection.Source;
import Credential = Keychain.Credential;
import Resource   = Library.Resource;

const DATA_CONNECTION = Principal.SELF('data-connection');

/**
 * Sources. A running sync gets its source's credential decrypted by DataConnectionService, read from Keychain as
 * Data Connection's account.
 */
@Injectable()
export class SourceService {

    constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly keychain:   KeychainService,
        private readonly library:    LibraryService,
        private readonly publisher:  PublisherService,
        private readonly repository: SourceRepository,
    ) {}



    // Every source type, with its config forms as JSON Schema.
    public definitions(): Record<Source.DefinitionId, Source.Definition> {
        return SOURCE_DEFINITIONS_WIRE;
    }



    // The config is validated against its definition here: the shared request only knows it's a record. Write on
    // the parent is asserted before Data Connection's account is granted anything (RLS checks it again on the row).
    public async create(principal: Principal, request: API.Create.Request): Promise<Source> {
        const definition = findDefinition(request.definitionId);

        if (!definition)
            throw new BadRequestException(`Unknown source type '${request.definitionId}'`);

        const config = definition.Config.safeParse(request.config);

        if (!config.success)
            throw new BadRequestException(`Invalid ${definition.displayName} config: ${z.prettifyError(config.error)}`);

        await this.assertConfig(principal, definition, request);
        await this.gatekeeper.assert(principal, 'write', request.parentRid);

        const source = await this.repository.create(principal, {
            rid:             Source.createRid(),
            name:            request.name,
            description:     request.description,
            parentRid:       request.parentRid,
            definitionId:    definition.id,
            config:          config.data,
            credentialRid:   request.credentialRid,
            outputFolderRid: request.outputFolderRid,
        });

        // Data Connection's account reads its credential for its probes and jobs. The service grants it: the source's
        // creator may not manage its credential.
        const grants: Pick<Gatekeeper.Grant, 'resourceRid' | 'subject' | 'role'>[] = [{
            resourceRid: source.rid,
            subject:     ACCOUNT.GrantSubject,
            role:        'editor',
        }];

        if (source.credentialRid) {
            grants.push({
                resourceRid: source.credentialRid,
                subject:     ACCOUNT.GrantSubject,
                role:        'viewer',
            });
        }

        await this.gatekeeper.grantMany(DATA_CONNECTION, grants);

        return source;
    }



    // Live, and discoverable (RLS).
    public async get(principal: Principal, rid: Source.Rid): Promise<Source> {
        const source = await this.repository.get(principal, rid);

        if (!source)
            throw new NotFoundException('Not found');

        return source;
    }



    // The open recorded with the read (audit).
    @RequireUserPrincipal('Only users open pages')
    public async open(
        principal:   Principal.User,
        rid:         Source.Rid,
        application: Platform.Application.Id,
    ): Promise<Source> {
        const source = await this.repository.open(principal, rid, application);

        if (!source)
            throw new NotFoundException('Not found');

        return source;
    }



    public async list(principal: Principal): Promise<Source[]> {
        return this.repository.list(principal);
    }



    // Keychain asserts the principal may use it (read).
    public async getCredential(principal: Principal, source: Source): Promise<Credential.Encrypted | null> {
        if (!source.credentialRid)
            return null;

        return this.keychain.getEncryptedBlob(principal, source.credentialRid);
    }



    // The credential the definition asks for, of its template and readable by the creator (Keychain checks read), and
    // a default output folder that's a project or folder they can see (404 otherwise).
    private async assertConfig(
        principal:  Principal,
        definition: SourceDefinition,
        request:    API.Create.Request,
    ): Promise<void> {

        const { credentialRid, outputFolderRid } = request;
        const { displayName, credential: template } = definition;

        if (template && !credentialRid)
            throw new BadRequestException(`A ${displayName} source needs a ${template.displayName} credential`);

        if (!template && credentialRid)
            throw new BadRequestException(`A ${displayName} source takes no credential`);

        if (template && credentialRid) {
            const credential = await this.keychain.getEncryptedBlob(principal, credentialRid);

            if (credential.templateId !== template.id) {
                throw new BadRequestException(
                    `A ${displayName} source needs a ${template.displayName} credential, not '${credential.templateId}'`,
                );
            }
        }

        if (outputFolderRid) {
            const folder = await this.library.get(principal, outputFolderRid);

            if (!Resource.CONTAINERS.includes(folder.type))
                throw new BadRequestException('A source\'s output folder must be a project or folder');
        }
    }



    // Its recipes taken down first, outside Postgres's transaction: a crash leaves the row for the rerun.
    @Purges('source')
    private async purge(rid: Source.Rid): Promise<void> {
        await this.publisher.unpublish(DATA_CONNECTION, rid);
        await this.repository.delete(DATA_CONNECTION, rid);
    }
}
