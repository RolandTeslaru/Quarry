import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Dataset, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { issueHandle, ResolveHandle } from '@quarry/platform-kernel/infra/mcp/handle';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { DatasetService } from '../dataset.service';

import Tools = Dataset.MCP;



@Injectable()
export class DatasetTools {

    public constructor(
        private readonly datasets: DatasetService,
        private readonly library:  LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_open'),
        description:  'Open a dataset by Library path or RID. A sequence pins the handle to that version. '
                    + 'Omit it to follow the latest commit. '
                    + 'Use quarry_dataset_list_versions to find earlier sequences. '
                    + 'Use quarry_dataset_preview for rows, or quarry_dataset_list_files if the schema is null. '
                    + `The handle expires after ${MCP.Handle.LIFETIME_MINUTES} minutes.`,
        inputSchema:  Tools.Open.Request,
        outputSchema: Tools.Open.Response,
    })
    public async open(
        request: Tools.Open.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Open.Response> {

        const { reference, sequence } = request;

        const rid                  = await this.library.resolveReference(principal, reference, Dataset.Rid);
        const { dataset, version } = await this.datasets.open(principal, rid, 'mcp', sequence);
        const handle               = await issueHandle(principal, rid, { sequence });

        // Catalog no longer stores row counts. Only the statistics tool scans the files.
        const rowCount = version.files.length === 0 ? 0 : null;

        return {
            handle,
            name:         dataset.name,
            description:  dataset.description,
            sequence:     version.sequence,
            lastSequence: dataset.lastSequence,
            rowCount,
            fileCount:    version.files.length,
            schema:       version.schema,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_list_versions'),
        description:  'List committed versions newest first, including file additions and schema changes. '
                    + 'Use nextOffset as offset to continue. Pass a sequence to quarry_dataset_open to inspect it.',
        inputSchema:  Tools.ListVersions.Request,
        outputSchema: Tools.ListVersions.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listVersions(
        request: Tools.ListVersions.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle('dataset') rid: Dataset.Rid,
    ): Promise<Tools.ListVersions.Response> {

        const { offset, limit } = request;

        const history = await this.datasets.getHistory(principal, rid, offset, limit);
        const changes = new Set(history.views.map(view => view.sequence));

        const versions: Tools.ListVersions.Entry[] = [];

        for (const { transaction, addedFiles, addedBytes } of history.transactions) {
            if (transaction.status !== 'committed')
                continue;

            versions.push({
                sequence:    transaction.sequence,
                committedAt: transaction.finishedAt?.toISOString() ?? null,
                type:        transaction.type,
                addedFiles,
                addedBytes,
                schemaChanged: changes.has(transaction.sequence),
            });
        }

        return {
            versions,
            nextOffset: history.nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_preview'),
        description:  'Read the first rows in schema column order. A pinned handle always reads its version. '
                    + 'On a latest handle, pass a sequence to preview one committed version.',
        inputSchema:  Tools.Preview.Request,
        outputSchema: Tools.Preview.Response,
        annotations:  { readOnlyHint: true },
    })
    public preview(
        request: Tools.Preview.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle(Tools.Selection) dataset: Tools.Selection,
    ): Promise<Tools.Preview.Response> {

        const { limit, sequence } = request;

        return this.datasets.preview(principal, dataset.rid, limit, dataset.sequence ?? sequence);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_get_column_stats'),
        description:  'Scan the opened version for its row count, null counts and approximate distinct counts '
                    + 'per column. This can be expensive on large datasets.',
        inputSchema:  Tools.GetColumnStats.Request,
        outputSchema: Tools.GetColumnStats.Response,
        annotations:  { readOnlyHint: true },
    })
    public getColumnStats(
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle(Tools.Selection) dataset: Tools.Selection,
    ): Promise<Tools.GetColumnStats.Response> {
        return this.datasets.getColumnStats(principal, dataset.rid, dataset.sequence);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_list_files'),
        description:  'List files in the opened version. Pass a file path to quarry_dataset_preview_file. '
                    + 'Use nextOffset as offset to read the next page.',
        inputSchema:  Tools.ListFiles.Request,
        outputSchema: Tools.ListFiles.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listFiles(
        request: Tools.ListFiles.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle(Tools.Selection) dataset: Tools.Selection,
    ): Promise<Tools.ListFiles.Response> {

        const { offset, limit } = request;

        const version = await this.datasets.getVersion(principal, dataset.rid, dataset.sequence);
        const end     = offset + limit;

        const files = [...version.files]
            .sort((left, right) => left.logicalPath.localeCompare(right.logicalPath))
            .slice(offset, end)
            .map(file => ({
                path:   file.logicalPath,
                format: file.format,
                bytes:  file.bytes,
            }));

        return {
            sequence:   version.sequence,
            files,
            nextOffset: end < version.files.length ? end : null,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_preview_file'),
        description:  'Preview a file in the opened version by its path from quarry_dataset_list_files. '
                    + 'Limit applies to CSV and Parquet rows. '
                    + `JSON returns up to ${Tools.PreviewFile.MAX_TEXT_CHARS} characters of text.`,
        inputSchema:  Tools.PreviewFile.Request,
        outputSchema: Tools.PreviewFile.Response,
        annotations:  { readOnlyHint: true },
    })
    public async previewFile(
        request: Tools.PreviewFile.Request,
        @CurrentPrincipal() principal: Principal.User,
        @ResolveHandle(Tools.Selection) dataset: Tools.Selection,
    ): Promise<Tools.PreviewFile.Response> {

        const { path, limit } = request;

        const file = await this.datasets.previewFile(principal, dataset.rid, path, limit, dataset.sequence);

        if (file.format !== 'json')
            return { file };

        const max = Tools.PreviewFile.MAX_TEXT_CHARS;

        return {
            file: {
                format:    file.format,
                text:      file.text.slice(0, max),
                truncated: file.truncated || file.text.length > max,
            },
        };
    }
}
