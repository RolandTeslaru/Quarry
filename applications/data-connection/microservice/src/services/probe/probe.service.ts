import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DataConnection, OSEnvironment } from '@quarry/shared/domain';
import { decryptCredential } from '@quarry/integrations/core/decrypt-credential';
import { findDefinition } from '@quarry/integrations/definitions';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { OSEnvironmentService } from '@quarry/os-environment-microservice';
import { ConnectorService } from '../connector/connector.service';
import { SourceService } from '../source/source.service';

import API   = DataConnection.API;
import Probe = DataConnection.Probe;

const DATA_CONNECTION = Principal.SELF('data-connection');

// What probes run in: the runtime image, which has Python, uv and quarry.data_connection.
const PROBE_IMAGE = OSEnvironment.Image.Schema.parse(process.env.DATA_CONNECTION_PROBE_IMAGE ?? 'quarry/code-workspace-runtime:dev');



// Asking a source's system something while a user waits: Test, Explore and Preview on its page. Each runs its type's
// probe (its connector template's probe.py) in the type's probe environ: one per template version, materialized the
// first time and shared by every source of the type (OS Environment). Read on the source, gated (a probe writes no
// row RLS could refuse) and audited; the credential is read as Data Connection's account, as a sync job's is: the
// source is the user's permission, never its credential.
@Injectable()
export class ProbeService {

    constructor(
        private readonly gatekeeper:     GatekeeperService,          // @SecurityGate's
        readonly audit:                  AuditService,               // @Audit's: it reads it, so not private
        private readonly sources:        SourceService,
        private readonly connectors:     ConnectorService,
        private readonly osEnvironments: OSEnvironmentService,
    ) {}



    // A failed test is an answer (the source said no), not an error.
    @Audit('read', () => ({ op: 'test' }))
    @SecurityGate('read')
    public async test(principal: Principal, rid: DataConnection.Source.Rid): Promise<API.Source.Test.Response> {
        try {
            await this.run(principal, rid, 'test', {});

            return { ok: true, error: null };
        }
        catch (error) {
            if (error instanceof ProbeFailed)
                return { ok: false, error: error.message };

            throw error;
        }
    }



    @Audit('read', () => ({ op: 'explore' }))
    @SecurityGate('read')
    public async explore(principal: Principal, rid: DataConnection.Source.Rid): Promise<API.Source.Explore.Response> {
        const tables = await this.run(principal, rid, 'explore', {});

        return API.Source.Explore.Response.parse({ tables });
    }



    @Audit('read', (table: DataConnection.Source.Table) => ({ op: 'preview', table: `${table.schema}.${table.name}` }))
    @SecurityGate('read')
    public async previewTable(principal: Principal, rid: DataConnection.Source.Rid, table: DataConnection.Source.Table, limit: number): Promise<API.Source.PreviewTable.Response> {
        const preview = await this.run(principal, rid, 'preview', { schema: table.schema, table: table.name, limit });

        return API.Source.PreviewTable.Response.parse(preview);
    }



    private async run(principal: Principal, rid: DataConnection.Source.Rid, probe: Probe.Name, args: Record<string, unknown>): Promise<unknown> {

        const source     = await this.sources.require(principal, rid);
        const encrypted  = await this.sources.credentialOf(DataConnection.ACCOUNT, source);
        const credential = decryptCredential(source, findDefinition(source.definitionId)!, encrypted);

        return this.runInEnviron(source, credential, probe, args);
    }



    // In the probe environ of the source's type and template version, created the first time, shared by every source
    // of that type. The source goes in revealed, on stdin only. A probe that raises is a 424: the source failed, not Quarry.
    private async runInEnviron(source: DataConnection.Source, credential: unknown, probe: Probe.Name, args: Record<string, unknown>): Promise<unknown> {

        const template = await this.connectors.getTemplate(source.definitionId);
        const key      = Probe.getEnvironKey(template.definition.id, template.definition.version);
        const spec     = Probe.getEnvironSpec(PROBE_IMAGE, template.workspace);

        const environ = await this.osEnvironments.ensureStableEnviron(DATA_CONNECTION, key, spec);

        const request = {
            source: {
                rid:        source.rid,
                config:     source.config,
                credential: source.credentialRid ? { rid: source.credentialRid, values: credential } : null,
            },
            arguments: args,
        };

        const { exitCode, stdout, stderr } = await this.osEnvironments.execInEnviron(DATA_CONNECTION, environ.rid, {
            command: Probe.getCommand(probe),
            stdin:   JSON.stringify(request),
        });

        const output = parseProbeOutput(stdout, stderr, exitCode);

        if ('error' in output)
            throw new ProbeFailed(output.error.message);

        return output.result;
    }
}



// A probe that ran and raised: the source's answer (password refused, no such table), not Quarry failing.
class ProbeFailed extends HttpException {

    constructor(message: string) {
        super(message, HttpStatus.FAILED_DEPENDENCY);
    }
}



// The runner prints one JSON object. Anything else (Python failing to start) is Quarry's failure, with its stderr.
function parseProbeOutput(stdout: string, stderr: string, exitCode: number): Probe.Output {
    try {
        return Probe.Output.parse(JSON.parse(stdout));
    }
    catch {
        throw new Error(`The probe runner exited ${exitCode}: ${stderr.trim().slice(-2000)}`);
    }
}

