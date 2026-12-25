import { BadRequestException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { Keychain } from '@quarry/shared/domain';
import { Encryption } from '@quarry/shared/server/encryption';
import { System } from '@quarry/shared/server/system';
import { CREDENTIAL_TEMPLATES_WIRE, findCredentialTemplate, type CredentialTemplate } from '@quarry/integrations/definitions';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { KeychainRepository, type StoredCredential } from './keychain.repository';

import API        = Keychain.API.Credential;
import Credential = Keychain.Credential;
import Template   = Keychain.Credential.Template;

/**
 * Credentials — library resources whose values are one encrypted blob.
 *
 *   discover  see it exists (Keychain lists it)
 *   read      use it: name it in a source; runs and probes act as someone with read
 *   write     change its values, reveal them
 *   manage    share it (Gatekeeper grants)
 *
 * The server encrypts on write and decrypts only to reveal; everything else
 * (runs, probes) gets the blob, which the Data Connection service decrypts.
 *
 * Rows are RLS's: discover to see one, write to create or change one. Reveal
 * and use are gated here — the blob sits on a row a discoverer can read, so
 * the database alone would let them through.
 */
@Injectable()
export class KeychainService implements OnModuleInit {

    private readonly log = System.log.withContext('Keychain');

    constructor(
        private readonly gatekeeper: GatekeeperService,
        readonly audit:              AuditService,
        private readonly repository: KeychainRepository,
    ) {}



    // Without the key nothing can be stored or revealed: fail at boot.
    public onModuleInit(): void {
        Encryption.assertConfigured();
    }



    public templates(): Record<Template.Id, Template> {
        return CREDENTIAL_TEMPLATES_WIRE;
    }



    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {
        return this.repository.list(principal, request);
    }



    public async create(principal: Principal, request: API.Create.Request): Promise<Credential> {
        const template = requireTemplate(request.templateId);

        return this.repository.create(principal, {
            rid:         Credential.createRid(),
            name:        request.name,
            description: request.description,
            parentRid:   request.parentRid,
            templateId:  template.id,
            blob:        Encryption.encrypt(parseValues(template, request.values)),
        });
    }



    public async get(principal: Principal, rid: Credential.Rid): Promise<Credential> {
        return (await this.require(principal, rid)).credential;
    }



    public async updateValues(principal: Principal, rid: Credential.Rid, values: Credential.Values): Promise<void> {
        const { credential } = await this.require(principal, rid);
        const template = requireTemplate(credential.templateId);

        await this.repository.setBlob(principal, rid, Encryption.encrypt(parseValues(template, values)));
    }



    @Audit('reveal')
    @SecurityGate('write')
    public async reveal(principal: Principal, rid: Credential.Rid): Promise<Credential.Values> {
        const { blob } = await this.require(principal, rid);

        this.log.info(`Credential ${rid} revealed by ${Principal.actorOf(principal) ?? 'the system'}`);

        return Encryption.decrypt(blob);
    }



    public async revealFromMap(
        principal: Principal,
        mapping:   Record<string, Credential.Rid>,
    ): Promise<Record<string, Credential.Revealed>> {

        const revealed: Record<string, Credential.Revealed> = {};

        for (const [key, rid] of Object.entries(mapping))
            revealed[key] = { rid, values: await this.reveal(principal, rid) };

        return revealed;
    }



    // Still encrypted: Data Connection hands it to the worker as is.
    @Audit('read', () => ({ op: 'use' }))
    @SecurityGate('read')
    public async getEncryptedBlob(principal: Principal, rid: Credential.Rid): Promise<Credential.Encrypted> {
        const { credential, blob } = await this.require(principal, rid);

        return { rid, templateId: credential.templateId, blob };
    }



    private async require(principal: Principal, rid: Credential.Rid): Promise<StoredCredential> {
        const stored = await this.repository.get(principal, rid);

        if (!stored)
            throw new NotFoundException('Not found');

        return stored;
    }



    @Purges('credential')
    private async purge(rid: Credential.Rid): Promise<void> {
        await this.repository.delete(Principal.SELF('keychain.purge'), rid);
    }
}

function requireTemplate(id: Template.Id): CredentialTemplate {
    const template = findCredentialTemplate(id);

    if (!template)
        throw new BadRequestException(`Unknown credential template '${id}'`);

    return template;
}

function parseValues(template: CredentialTemplate, values: Credential.Values): Credential.Values {
    const parsed = template.Fields.safeParse(values);

    if (!parsed.success)
        throw new BadRequestException(`Invalid ${template.displayName} credential: ${z.prettifyError(parsed.error)}`);

    return parsed.data;
}
