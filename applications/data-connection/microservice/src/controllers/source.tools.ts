import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { DataConnection, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { DataConnectionService } from '../data-connection.service';
import { ProbeFailed } from '../services/probe/probe.service';

import Source = DataConnection.Source;
import Sync   = DataConnection.Sync;
import Tools  = DataConnection.MCP;



@Injectable()
export class SourceTools {

    public constructor(
        private readonly dataConnection: DataConnectionService,
        private readonly library:        LibraryService,
    ) {}



    // ── Sources ──────────────────────────────────────────────────────────────────────────────────────────────────────

    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_list_definitions'),
        description:  'List Data Connection connector types, what each can browse, and its Keychain credential template.',
        outputSchema: Tools.ListDefinitions.Response,
        annotations:  { readOnlyHint: true },
    })
    public listDefinitions(): Tools.ListDefinitions.Response {

        const definitions = this.dataConnection.sources.definitions();

        return {
            definitions: Object.values(definitions).map(definition => ({
                id:                   definition.id,
                displayName:          definition.displayName,
                capabilities:         definition.capabilities,
                credentialTemplateId: definition.credentialTemplateId,
            })),
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_list'),
        description:  'Find visible sources across projects. Filter by definitionId from quarry_source_list_definitions '
                    + '(e.g. postgres). Pass nextOffset as offset to continue with the same filter.',
        inputSchema:  Tools.List.Request,
        outputSchema: Tools.List.Response,
        annotations:  { readOnlyHint: true },
    })
    public async list(
        request: Tools.List.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.List.Response> {

        const { definitionId, offset, limit } = request;

        const sources = await this.dataConnection.sources.list(principal, {
            definitionId,
            offset,
            limit: limit + 1,
        });

        return {
            sources:    sources.slice(0, limit).map(getSourceEntry),
            nextOffset: sources.length > limit ? offset + limit : null,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_get'),
        description:  'Inspect a source by Library path or RID to see its connector capabilities and output folder.',
        inputSchema:  Tools.Get.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const { reference } = request;

        const rid        = await this.library.resolveReference(principal, reference, Source.Rid);
        const source     = await this.dataConnection.sources.get(principal, rid);
        const definition = this.dataConnection.sources.definitions()[source.definitionId];

        return {
            ...getSourceEntry(source),
            description:     source.description,
            outputFolderRid: source.outputFolderRid,
            capabilities:    definition.capabilities,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_create'),
        description:  'Create a source using an existing Keychain credential. Data Connection receives access '
                    + 'to use it for this source. Test connectivity separately with quarry_source_test.',
        inputSchema:  Tools.Create.Request,
        outputSchema: Tools.Create.Response,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: Tools.Create.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Create.Response> {

        const source = await this.dataConnection.sources.create(principal, request);

        return getSourceEntry(source);
    }



    // ── Probes ───────────────────────────────────────────────────────────────────────────────────────────────────────

    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_test'),
        description:  'Check whether Quarry can connect to the external system using the configured source.',
        inputSchema:  Tools.Test.Request,
        outputSchema: Tools.Test.Response,
        annotations:  { readOnlyHint: true },
    })
    public async test(
        request: Tools.Test.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Test.Response> {

        const { ok } = await this.dataConnection.probes.test(principal, request.rid);

        return { ok };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_list_tables'),
        description:  'List live schemas and tables or MongoDB collections. Pass schema and name as schema '
                    + 'and table to quarry_source_preview_table.',
        inputSchema:  Tools.ListTables.Request,
        outputSchema: Tools.ListTables.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listTables(
        request: Tools.ListTables.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListTables.Response> {

        const { rid, schema } = request;

        const { tables } = await this.dataConnection.probes.explore(principal, rid)
            .catch(reportProbeFailure);

        const matches = tables.filter(table => schema === undefined || table.schema === schema);

        const { items, nextOffset } = MCP.Page.select(matches, request);

        return {
            tables: items,
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_browse_files'),
        description:  'Browse a live file source one level at a time. Pass a folder as prefix to descend. '
                    + 'Use nextOffset to continue. If truncated, narrow the prefix to see more from the connector.',
        inputSchema:  Tools.BrowseFiles.Request,
        outputSchema: Tools.BrowseFiles.Response,
        annotations:  { readOnlyHint: true },
    })
    public async browseFiles(
        request: Tools.BrowseFiles.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.BrowseFiles.Response> {

        const { rid, prefix, offset, limit } = request;

        const folder = await this.dataConnection.probes.browse(principal, rid, prefix)
            .catch(reportProbeFailure);

        const end    = offset + limit;
        const count  = folder.folders.length;

        return {
            prefix:     folder.prefix,
            folders:    folder.folders.slice(offset, end),
            files:      folder.files.slice(Math.max(0, offset - count), Math.max(0, end - count)),
            truncated:  folder.truncated,
            nextOffset: end < count + folder.files.length ? end : null,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_preview_table'),
        description:  'Read live column names, types and the first rows in column order. Defaults to 10 rows.',
        inputSchema:  Tools.PreviewTable.Request,
        outputSchema: Tools.PreviewTable.Response,
        annotations:  { readOnlyHint: true },
    })
    public previewTable(
        request: Tools.PreviewTable.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.PreviewTable.Response> {

        const { rid, schema, table, limit } = request;

        return this.dataConnection.probes.previewTable(principal, rid, {
            schema,
            name: table,
        }, limit).catch(reportProbeFailure);
    }



    // ── Syncs ────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_list_syncs'),
        description:  'Inspect sync locations and outputs. Run a sync via quarry_forge_start_build with '
                    + '{"target":{"type":"manual","resourceRids":["<outputDatasetRid>"]},"forceBuild":true}.',
        inputSchema:  Tools.ListSyncs.Request,
        outputSchema: Tools.ListSyncs.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listSyncs(
        request: Tools.ListSyncs.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListSyncs.Response> {

        const syncs = await this.dataConnection.syncs.list(principal, request.rid);

        const { items, nextOffset } = MCP.Page.select(syncs, request);

        return {
            syncs: items.map(getSyncEntry),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_source_create_sync'),
        description:  'Create a sync and a new empty dataset for a table, collection or matching files. '
                    + 'Load a snapshot separately with quarry_forge_start_build using outputDatasetRid '
                    + 'in target.resourceRids and forceBuild true.',
        inputSchema:  Tools.CreateSync.Request,
        outputSchema: Tools.CreateSync.Response,
        annotations:  { destructiveHint: false },
    })
    public async createSync(
        request: Tools.CreateSync.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.CreateSync.Response> {

        const { rid, name, config, output } = request;

        const sync = await this.dataConnection.syncs.create(principal, rid, {
            name,
            config,
            output,
            schedule: null,
        });

        return getSyncEntry(sync);
    }
}



function getSourceEntry(source: Source) {
    return {
        rid:          source.rid,
        name:         source.name,
        parentRid:    source.parentRid,
        definitionId: source.definitionId,
    };
}



function getSyncEntry(sync: Sync) {
    return {
        rid:              sync.rid,
        name:             sync.name,
        outputDatasetRid: sync.outputDatasetRid,
        location:         Tools.Location.parse(sync.config),
        enabled:          sync.enabled,
        schedule:         sync.schedule,
    };
}



// Connector exceptions can contain credential values or signed URLs.
function reportProbeFailure(error: unknown): never {
    if (error instanceof ProbeFailed)
        throw new ProbeFailed('Source probe failed. Check the connection and selection in Data Connection.');

    throw error;
}
