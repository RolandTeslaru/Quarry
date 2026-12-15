import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DataConnection } from '@quarry/shared/domain';
import { Encryption } from '@quarry/shared/server/encryption';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { KubesService } from '@quarry/kubes-microservice';
import { Env } from '../../domain/env';
import { ConnectorTemplate } from '../../domain/connector-template';
import { SourceService } from '../source/source.service';

import API    = DataConnection.API;
import Probe  = DataConnection.Probe;
import Source = DataConnection.Source;

const DATA_CONNECTION = Principal.SELF('data-connection');



@Injectable()
export class ProbeService {

    public constructor(
        private readonly gatekeeper: GatekeeperService, // @SecurityGate's
        public readonly audit:       AuditService, // @Audit's
        private readonly sources:    SourceService,
        private readonly kubes:      KubesService,
    ) {}



    // A failed test is an answer (the source said no), not an error.
    @Audit('read', () => ({ op: 'test' }))
    @SecurityGate('read')
    public async test(principal: Principal, rid: Source.Rid): Promise<API.Source.Test.Response> {

        try {
            await this.runInEnviron(principal, rid, 'test', {});

            return {
                ok:    true,
                error: null,
            };
        }
        catch (error) {
            if (error instanceof ProbeFailed) {
                return {
                    ok:    false,
                    error: error.message,
                };
            }

            throw error;
        }
    }



    @Audit('read', () => ({ op: 'explore' }))
    @SecurityGate('read')
    public async explore(principal: Principal, rid: Source.Rid): Promise<API.Source.Explore.Response> {

        const tables = await this.runInEnviron(principal, rid, 'explore', {});

        return API.Source.Explore.Response.parse({ tables });
    }



    @Audit('read', (prefix: string) => ({
        op: 'browse',
        prefix,
    }))
    @SecurityGate('read')
    public async browse(principal: Principal, rid: Source.Rid, prefix: string): Promise<API.Source.Browse.Response> {

        const folder = await this.runInEnviron(principal, rid, 'browse', { prefix });

        return API.Source.Browse.Response.parse(folder);
    }



    @Audit('read', (table: Source.Table) => ({
        op:    'preview',
        table: `${table.schema}.${table.name}`,
    }))
    @SecurityGate('read')
    public async previewTable(
        principal: Principal,
        rid:       Source.Rid,
        table:     Source.Table,
        limit:     number,
    ): Promise<API.Source.PreviewTable.Response> {

        const preview = await this.runInEnviron(principal, rid, 'preview', {
            schema: table.schema,
            table:  table.name,
            limit,
        });

        return API.Source.PreviewTable.Response.parse(preview);
    }



    private async runInEnviron(
        principal: Principal,
        rid:       Source.Rid,
        probe:     Probe.Name,
        args:      Probe.Request['arguments'],
    ): Promise<unknown> {

        // Read access to a source lets the user probe it without access to its credential.
        const source    = await this.sources.get(principal, rid);
        const encrypted = await this.sources.getCredential(DataConnection.ACCOUNT, source);

        const template = await ConnectorTemplate.load(source.definitionId);
        const key      = Probe.getEnvironKey(template.definition.id, template.definition.version);
        const spec     = Probe.getEnvironSpec(Env.PROBE_IMAGE, template.workspace);

        const environ = await this.kubes.environs.ensure(DATA_CONNECTION, key, spec);

        const request: Probe.Request = {
            source: {
                rid:        source.rid,
                config:     source.config,
                credential: encrypted && {
                    rid:    encrypted.rid,
                    values: Encryption.decrypt(encrypted.blob),
                },
            },
            arguments: args,
        };

        const { exitCode, stdout, stderr } = await this.kubes.environs.exec(DATA_CONNECTION, environ, {
            command: Probe.getCommand(probe),
            stdin:   JSON.stringify(request),
        });

        const output = Probe.parseStdout(stdout, stderr, exitCode);

        if ('error' in output)
            throw new ProbeFailed(output.error.message);

        return output.result;
    }
}



export class ProbeFailed extends HttpException {

    public constructor(message: string) {
        super(message, HttpStatus.FAILED_DEPENDENCY);
    }
}
